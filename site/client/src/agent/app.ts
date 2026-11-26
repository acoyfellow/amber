import { Command, UiSchema } from "@effect/ui";
import { Html } from "@effect/ui/html";
import { Effect, Layer, Option, Schema } from "effect";
import releaseSource from "../../../programs/release.ts?raw";
import { AnswerText, ProgramId, Snapshot, Source } from "../../../shared/protocol";
import { ProgramClient } from "../rpc";
import { agentView } from "./view";

export const AgentBusy = UiSchema.TaggedEnum({
	Idle: {},
	Starting: {},
	Answering: {},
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
	ClickedYes: {},
	ClickedNo: {},
	ClickedKill: {},
	CompletedKill: {},
	GotSnapshot: { snapshot: Snapshot },
	FailedRequest: { reason: Schema.String },
});

export type AgentMessage = typeof AgentMessage.Type;

const RELEASE_SOURCE = Source.make(releaseSource);

const YES_ANSWER = AnswerText.make("true");

const NO_ANSWER = AnswerText.make("false");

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
	args: { id: ProgramId, answer: AnswerText },
	success: AgentMessage,
}) {
	static readonly layer = this.toLayer(
		Effect.gen(function* () {
			const client = yield* ProgramClient;

			return ({ id, answer }) =>
				client.Answer({ id, answer }).pipe(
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
		ClickedYes: ($) => {
			if (!isIdle($.model.busy)) return $.model;

			return $.evolve({ busy: AgentBusy.Answering(), justKilled: false, error: Option.none() }).run(AgentAnswer.make({ id: $.model.id, answer: YES_ANSWER }));
		},
		ClickedNo: ($) => {
			if (!isIdle($.model.busy)) return $.model;

			return $.evolve({ busy: AgentBusy.Answering(), justKilled: false, error: Option.none() }).run(AgentAnswer.make({ id: $.model.id, answer: NO_ANSWER }));
		},
		ClickedKill: ($) => {
			if (!isIdle($.model.busy)) return $.model;

			return $.evolve({ busy: AgentBusy.Killing(), error: Option.none() }).run(AgentKill.make({ id: $.model.id }));
		},
		CompletedKill: ($) => $.evolve({ justKilled: true }).run(AgentFetch.make({ id: $.model.id })),
		GotSnapshot: ($, { snapshot }) => $.evolve({ snapshot: Option.some(snapshot), busy: AgentBusy.Idle(), error: Option.none() }),
		FailedRequest: ($, { reason }) => $.evolve({ busy: AgentBusy.Idle(), error: Option.some(reason) }),
	},
	view: agentView,
});
