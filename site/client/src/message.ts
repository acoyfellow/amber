import { UiSchema } from "@effect/ui";
import { Schema } from "effect";
import { Snapshot } from "../../shared/protocol";
import { PlayTab } from "./model";
import { PresetKey } from "./presets";

export const Message = UiSchema.TaggedEnum({
	PickedPlayTab: { tab: PlayTab },
	PickedPreset: { preset: PresetKey },
	EditedSource: { value: Schema.String },
	ClickedRun: {},
	ClickedQuickAnswer: { answer: Schema.String },
	EditedAnswer: { value: Schema.String },
	SubmittedAnswer: {},
	ClickedKill: {},
	CompletedKill: {},
	ClickedNew: {},
	GotSnapshot: { snapshot: Snapshot },
	FailedRequest: { reason: Schema.String },
	Polled: {},
});

export type Message = typeof Message.Type;
