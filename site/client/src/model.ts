import { UiSchema } from "@effect/ui";
import { Schema } from "effect";
import { ProgramId, Snapshot } from "../../shared/protocol";
import { PresetKey } from "./presets";

export const Busy = UiSchema.TaggedEnum({
	Idle: {},
	Starting: {},
	Answering: {},
	Killing: {},
});

export type Busy = typeof Busy.Type;

export const PlayTab = Schema.Literals(["dungeon", "repl"]);

export type PlayTab = typeof PlayTab.Type;

export const Model = Schema.Struct({
	id: ProgramId,
	playTab: PlayTab,
	preset: PresetKey,
	source: Schema.String,
	snapshot: Schema.Option(Snapshot),
	busy: Busy,
	answerDraft: Schema.String,
	draftForStep: Schema.Number,
	notice: Schema.Option(Schema.String),
});

export type Model = typeof Model.Type;
