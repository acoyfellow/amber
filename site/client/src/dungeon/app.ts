import { Command, UiSchema } from "@effect/ui";
import { Html } from "@effect/ui/html";
import { Effect, Layer, Option, Schema } from "effect";
import dungeonSource from "../../../programs/dungeon.ts?raw";
import { AnswerText, ProgramId, Snapshot, Source } from "../../../shared/protocol";
import { ProgramClient } from "../rpc";
import { dungeonView } from "./view";

export const DungeonBusy = UiSchema.TaggedEnum({
	Idle: {},
	Starting: {},
	Moving: {},
	Killing: {},
});

export type DungeonBusy = typeof DungeonBusy.Type;

export const DungeonModel = Schema.Struct({
	id: ProgramId,
	snapshot: Schema.Option(Snapshot),
	busy: DungeonBusy,
	showCode: Schema.Boolean,
	justKilled: Schema.Boolean,
	error: Schema.Option(Schema.String),
});

export type DungeonModel = typeof DungeonModel.Type;

export const DungeonMessage = UiSchema.TaggedEnum({
	ClickedPlay: {},
	PickedOption: { index: Schema.Number },
	ClickedKill: {},
	CompletedKill: {},
	ToggledCode: {},
	GotSnapshot: { snapshot: Snapshot },
	FailedRequest: { reason: Schema.String },
});

export type DungeonMessage = typeof DungeonMessage.Type;

const reasonOf = (error: { readonly message: string }) => error.message;

const DUNGEON_SOURCE = Source.make(dungeonSource);

const freshDungeonId = (): ProgramId => ProgramId.make(`d-${crypto.randomUUID()}`);

export class DungeonStart extends Command.Service<DungeonStart>()("amber/DungeonStart", {
	args: { id: ProgramId },
	success: DungeonMessage,
}) {
	static readonly layer = this.toLayer(
		Effect.gen(function* () {
			const client = yield* ProgramClient;

			return ({ id }) =>
				client.Start({ id, source: DUNGEON_SOURCE }).pipe(
					Effect.map((snapshot) => DungeonMessage.GotSnapshot({ snapshot })),
					Effect.catch((error) => Effect.succeed(DungeonMessage.FailedRequest({ reason: reasonOf(error) }))),
				);
		}),
	);
}

export class DungeonAnswer extends Command.Service<DungeonAnswer>()("amber/DungeonAnswer", {
	args: { id: ProgramId, answer: AnswerText },
	success: DungeonMessage,
}) {
	static readonly layer = this.toLayer(
		Effect.gen(function* () {
			const client = yield* ProgramClient;

			return ({ id, answer }) =>
				client.Answer({ id, answer }).pipe(
					Effect.map((snapshot) => DungeonMessage.GotSnapshot({ snapshot })),
					Effect.catch((error) => Effect.succeed(DungeonMessage.FailedRequest({ reason: reasonOf(error) }))),
				);
		}),
	);
}

export class DungeonKill extends Command.Service<DungeonKill>()("amber/DungeonKill", {
	args: { id: ProgramId },
	success: DungeonMessage,
}) {
	static readonly layer = this.toLayer(
		Effect.gen(function* () {
			const client = yield* ProgramClient;

			return ({ id }) => client.Kill({ id }).pipe(Effect.ignoreCause, Effect.as(DungeonMessage.CompletedKill()));
		}),
	);
}

export class DungeonFetch extends Command.Service<DungeonFetch>()("amber/DungeonFetch", {
	args: { id: ProgramId },
	success: DungeonMessage,
}) {
	static readonly layer = this.toLayer(
		Effect.gen(function* () {
			const client = yield* ProgramClient;

			return ({ id }) =>
				client.Snapshot({ id }).pipe(
					Effect.map((snapshot) => DungeonMessage.GotSnapshot({ snapshot })),
					Effect.catch((error) => Effect.succeed(DungeonMessage.FailedRequest({ reason: reasonOf(error) }))),
				);
		}),
	);
}

export const DungeonCommandsLive = Layer.mergeAll(DungeonStart.layer, DungeonAnswer.layer, DungeonKill.layer, DungeonFetch.layer);

export const DUNGEON_CODE = dungeonSource;

const isIdle = DungeonBusy.is("Idle");

export const DungeonGame = Html.component({
	name: "DungeonGame",
	model: DungeonModel,
	message: DungeonMessage,
}).make({
	init: () => ({
		id: freshDungeonId(),
		snapshot: Option.none(),
		busy: DungeonBusy.Idle(),
		showCode: false,
		justKilled: false,
		error: Option.none(),
	}),
	update: {
		ClickedPlay: ($) => {
			if (!isIdle($.model.busy)) return $.model;

			const id = Option.isSome($.model.snapshot) ? freshDungeonId() : $.model.id;

			return $.evolve({ id, busy: DungeonBusy.Starting(), justKilled: false, error: Option.none() }).run(DungeonStart.make({ id }));
		},
		PickedOption: ($, { index }) =>
			isIdle($.model.busy)
				? $.evolve({ busy: DungeonBusy.Moving(), justKilled: false, error: Option.none() }).run(DungeonAnswer.make({ id: $.model.id, answer: AnswerText.make(String(index)) }))
				: $.model,
		ClickedKill: ($) => (isIdle($.model.busy) ? $.evolve({ busy: DungeonBusy.Killing(), error: Option.none() }).run(DungeonKill.make({ id: $.model.id })) : $.model),
		CompletedKill: ($) => $.evolve({ justKilled: true }).run(DungeonFetch.make({ id: $.model.id })),
		ToggledCode: ($) => $.evolve({ showCode: (open) => !open }),
		GotSnapshot: ($, { snapshot }) => $.evolve({ snapshot: Option.some(snapshot), busy: DungeonBusy.Idle(), error: Option.none() }),
		FailedRequest: ($, { reason }) => $.evolve({ error: Option.some(reason), busy: DungeonBusy.Idle() }),
	},
	view: dungeonView,
});
