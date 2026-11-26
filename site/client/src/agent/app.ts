import { Command, UiSchema } from "@effect/ui";
import { Html } from "@effect/ui/html";
import { Duration, Effect, Layer, Option, Schema } from "effect";
import releaseSource from "../../../programs/release.ts?raw";
import { AnswerText, isWaiting, ProgramId, Snapshot, Source } from "../../../shared/protocol";
import { ProgramClient } from "../rpc";
import { agentView } from "./view";

export const AgentBusy = UiSchema.TaggedEnum({
	Idle: {},
	Starting: {},
	Preflight: {},
	Deciding: {},
	Deploying: {},
	Killing: {},
});

export type AgentBusy = typeof AgentBusy.Type;

export const AgentModel = Schema.Struct({
	id: ProgramId,
	snapshot: Schema.Option(Snapshot),
	busy: AgentBusy,
	justKilled: Schema.Boolean,
	error: Schema.Option(Schema.String),
});

export type AgentModel = typeof AgentModel.Type;

export const AgentMessage = UiSchema.TaggedEnum({
	ClickedRestart: {},
	ClickedApprove: {},
	ClickedRefuse: {},
	ClickedKill: {},
	CompletedKill: {},
	GotSnapshot: { snapshot: Snapshot },
	FailedRequest: { reason: Schema.String },
});

export type AgentMessage = typeof AgentMessage.Type;

export const RELEASE_CODE = releaseSource;

const RELEASE_SOURCE = Source.make(releaseSource);

const PREFLIGHT_ANSWER = AnswerText.make(
	JSON.stringify({
		git: "clean",
		tests: "71/71 passed",
		targets: [
			{ name: "staging", changed: true, account: "29db7c74", command: "wrangler deploy --env staging" },
			{ name: "production", changed: true, account: "29db7c74", command: "CLOUDFLARE_ACCOUNT_ID=29db7c74 wrangler deploy" },
		],
	}),
);

const APPROVE_ANSWER = AnswerText.make(JSON.stringify({ approved: true }));

const REFUSE_ANSWER = AnswerText.make(JSON.stringify({ approved: false, reason: "outside deploy window" }));

const deployAnswerFor = (rawArgs: string): typeof AnswerText.Type => {
	const parsed = Schema.decodeUnknownOption(Schema.fromJsonString(Schema.Struct({ target: Schema.String })))(rawArgs);
	const tag = Option.match(parsed, { onNone: () => "rel", onSome: ({ target }) => (target === "production" ? "prod-c05fca12" : "stg-88a84df4") });

	return AnswerText.make(JSON.stringify({ version: tag }));
};

const reasonOf = (error: { readonly message: string }) => error.message;

const freshAgentId = (): ProgramId => ProgramId.make(`a-${crypto.randomUUID()}`);

export class AgentStart extends Command.Service<AgentStart>()("amber/AgentStart", {
	args: { id: ProgramId },
	success: AgentMessage,
}) {
	static readonly layer = this.toLayer(
		Effect.gen(function* () {
			const client = yield* ProgramClient;

			return ({ id }) =>
				client.Start({ id, source: RELEASE_SOURCE }).pipe(
					Effect.map((snapshot) => AgentMessage.GotSnapshot({ snapshot })),
					Effect.catch((error) => Effect.succeed(AgentMessage.FailedRequest({ reason: reasonOf(error) }))),
				);
		}),
	);
}

export class AgentAnswer extends Command.Service<AgentAnswer>()("amber/AgentAnswer", {
	args: { id: ProgramId, answer: AnswerText, delayMs: Schema.Number },
	success: AgentMessage,
}) {
	static readonly layer = this.toLayer(
		Effect.gen(function* () {
			const client = yield* ProgramClient;

			return ({ id, answer, delayMs }) =>
				(delayMs > 0 ? Effect.sleep(Duration.millis(delayMs)) : Effect.void).pipe(
					Effect.andThen(client.Answer({ id, answer })),
					Effect.map((snapshot) => AgentMessage.GotSnapshot({ snapshot })),
					Effect.catch((error) => Effect.succeed(AgentMessage.FailedRequest({ reason: reasonOf(error) }))),
				);
		}),
	);
}

export class AgentKill extends Command.Service<AgentKill>()("amber/AgentKill", {
	args: { id: ProgramId },
	success: AgentMessage,
}) {
	static readonly layer = this.toLayer(
		Effect.gen(function* () {
			const client = yield* ProgramClient;

			return ({ id }) => client.Kill({ id }).pipe(Effect.ignoreCause, Effect.as(AgentMessage.CompletedKill()));
		}),
	);
}

export class AgentFetch extends Command.Service<AgentFetch>()("amber/AgentFetch", {
	args: { id: ProgramId },
	success: AgentMessage,
}) {
	static readonly layer = this.toLayer(
		Effect.gen(function* () {
			const client = yield* ProgramClient;

			return ({ id }) =>
				client.Snapshot({ id }).pipe(
					Effect.map((snapshot) => AgentMessage.GotSnapshot({ snapshot })),
					Effect.catch((error) => Effect.succeed(AgentMessage.FailedRequest({ reason: reasonOf(error) }))),
				);
		}),
	);
}

export const AgentCommandsLive = Layer.mergeAll(AgentStart.layer, AgentAnswer.layer, AgentKill.layer, AgentFetch.layer);

const isIdle = (busy: AgentBusy): boolean => AgentBusy.is("Idle")(busy);

export const AgentWorkbench = Html.component({
	name: "AgentWorkbench",
	model: AgentModel,
	message: AgentMessage,
}).make({
	init: ($) => {
		const id = freshAgentId();

		return $.set({
			id,
			snapshot: Option.none(),
			busy: AgentBusy.Starting(),
			justKilled: false,
			error: Option.none(),
		}).run(AgentStart.make({ id }));
	},
	update: {
		ClickedRestart: ($) => {
			if (!isIdle($.model.busy)) return $.model;
			const id = freshAgentId();

			return $.evolve({ id, snapshot: Option.none(), busy: AgentBusy.Starting(), justKilled: false, error: Option.none() }).run(AgentStart.make({ id }));
		},
		ClickedApprove: ($) => {
			if (!isIdle($.model.busy)) return $.model;

			return $.evolve({ busy: AgentBusy.Deciding(), justKilled: false, error: Option.none() }).run(
				AgentAnswer.make({ id: $.model.id, answer: APPROVE_ANSWER, delayMs: 0 }),
			);
		},
		ClickedRefuse: ($) => {
			if (!isIdle($.model.busy)) return $.model;

			return $.evolve({ busy: AgentBusy.Deciding(), justKilled: false, error: Option.none() }).run(
				AgentAnswer.make({ id: $.model.id, answer: REFUSE_ANSWER, delayMs: 0 }),
			);
		},
		ClickedKill: ($) => {
			if (!isIdle($.model.busy)) return $.model;

			return $.evolve({ busy: AgentBusy.Killing(), error: Option.none() }).run(AgentKill.make({ id: $.model.id }));
		},
		CompletedKill: ($) => $.evolve({ justKilled: true }).run(AgentFetch.make({ id: $.model.id })),
		GotSnapshot: ($, { snapshot }) => {
			const waiting = Option.filter(snapshot.outcome, isWaiting);

			if (Option.isSome(waiting) && waiting.value.call.name === "check") {
				return $.evolve({ snapshot: Option.some(snapshot), busy: AgentBusy.Preflight(), error: Option.none() }).run(
					AgentAnswer.make({ id: $.model.id, answer: PREFLIGHT_ANSWER, delayMs: 0 }),
				);
			}

			if (Option.isSome(waiting) && waiting.value.call.name === "deploy") {
				return $.evolve({ snapshot: Option.some(snapshot), busy: AgentBusy.Deploying(), error: Option.none() }).run(
					AgentAnswer.make({ id: $.model.id, answer: deployAnswerFor(waiting.value.call.args), delayMs: 260 }),
				);
			}

			return $.evolve({ snapshot: Option.some(snapshot), busy: AgentBusy.Idle(), error: Option.none() });
		},
		FailedRequest: ($, { reason }) => $.evolve({ busy: AgentBusy.Idle(), error: Option.some(reason) }),
	},
	view: agentView,
});
