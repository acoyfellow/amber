import { Head, Subscription } from "@effect/ui";
import { Html } from "@effect/ui/html";
import { Duration, Effect, Option, Schema, Stream } from "effect";
import { isRunning as isRunningOutcome, isWaiting, ProgramId, type Snapshot } from "../../shared/protocol";
import { AgentWorkbench } from "./agent/app";
import { Answer, decodeAnswer, decodeSource, Fetch, Kill, ShowProgram, Start, StartFresh } from "./command";
import { DungeonGame } from "./dungeon/app";
import { Message } from "./message";
import { Busy, Model } from "./model";
import { presetFor, suggestedAnswer } from "./presets";
import { pageTitle, pageView } from "./view";

const decodeId = Schema.decodeUnknownOption(ProgramId);

const PAGE_ROUTE = /^\/p\/([^/]+)\/?$/;

const POLL = Duration.millis(300);

export const Flags = Schema.Struct({ id: ProgramId, isNew: Schema.Boolean });

export type Flags = typeof Flags.Type;

const freshId = (): ProgramId => ProgramId.make(`p-${crypto.randomUUID()}`);

export const flags: Effect.Effect<Flags> = Effect.sync(() =>
	Option.match(decodeId(PAGE_ROUTE.exec(globalThis.location.pathname)?.[1]), {
		onSome: (id) => ({ id, isNew: false }),
		onNone: () => ({ id: freshId(), isNew: true }),
	}),
);

export const initialModel = ({ id, isNew }: Flags): Model => ({
	id,
	playTab: isNew ? "dungeon" : "repl",
	preset: "approvals",
	source: presetFor("approvals").source,
	snapshot: Option.none(),
	busy: Busy.Idle(),
	answerDraft: "",
	draftForStep: 0,
	notice: Option.none(),
});

const isIdle = (model: Model): boolean => Busy.is("Idle")(model.busy);

const isRunning = (model: Model): boolean => Option.exists(Option.flatMap(model.snapshot, (snapshot) => snapshot.outcome), isRunningOutcome);

const applySnapshot = (model: Model, snapshot: Snapshot): Model => {
	const waiting = Option.map(Option.filter(snapshot.outcome, isWaiting), (outcome) => outcome.call);
	const freshCall = Option.isSome(waiting) && snapshot.totalSteps !== model.draftForStep;

	return {
		...model,
		snapshot: Option.some(snapshot),
		busy: Busy.Idle(),
		notice: Option.none(),
		answerDraft: freshCall ? Option.match(waiting, { onNone: () => model.answerDraft, onSome: suggestedAnswer }) : model.answerDraft,
		draftForStep: freshCall ? snapshot.totalSteps : model.draftForStep,
	};
};

export const Playground = Html.component({
	name: "Playground",
	props: Flags,
	model: Model,
	message: Message,
}).make({
	init: ($) => {
		const model = initialModel($.props);

		return $.props.isNew ? model : $.set(model).run(Fetch.make({ id: $.props.id }));
	},
	update: {
		PickedPlayTab: ($, { tab }) => $.evolve({ playTab: tab }),
		PickedPreset: ($, { preset }) => $.evolve({ preset, source: presetFor(preset).source, notice: Option.none() }),
		EditedSource: ($, { value }) => $.evolve({ source: value }),
		ClickedRun: ($) => {
			if (!isIdle($.model)) return $.model;

			return Option.match(decodeSource($.model.source), {
				onNone: () => $.evolve({ notice: Option.some("The program must be 1 to 8000 characters."), busy: Busy.Idle() }),
				onSome: (source) =>
					$.evolve({ busy: Busy.Starting(), notice: Option.none(), draftForStep: 0 }).run(Start.make({ id: $.model.id, source }), ShowProgram.make({ id: $.model.id })),
			});
		},
		ClickedQuickAnswer: ($, { answer }) => {
			if (!isIdle($.model)) return $.model;

			return Option.match(decodeAnswer(answer.trim()), {
				onNone: () => $.evolve({ notice: Option.some("The answer must be 1 to 16000 characters of JSON."), busy: Busy.Idle() }),
				onSome: (value) => $.evolve({ busy: Busy.Answering(), notice: Option.none() }).run(Answer.make({ id: $.model.id, answer: value })),
			});
		},
		EditedAnswer: ($, { value }) => $.evolve({ answerDraft: value }),
		SubmittedAnswer: ($) => {
			if (!isIdle($.model)) return $.model;

			return Option.match(decodeAnswer($.model.answerDraft.trim()), {
				onNone: () => $.evolve({ notice: Option.some("The answer must be 1 to 16000 characters of JSON."), busy: Busy.Idle() }),
				onSome: (value) => $.evolve({ busy: Busy.Answering(), notice: Option.none() }).run(Answer.make({ id: $.model.id, answer: value })),
			});
		},
		ClickedKill: ($) => (isIdle($.model) ? $.evolve({ busy: Busy.Killing() }).run(Kill.make({ id: $.model.id })) : $.model),
		CompletedKill: ($) => $.run(Fetch.make({ id: $.model.id })),
		ClickedNew: ($) => $.run(StartFresh.make({})),
		GotSnapshot: ($, { snapshot }) => applySnapshot($.model, snapshot),
		FailedRequest: ($, { reason }) => $.evolve({ notice: Option.some(reason), busy: Busy.Idle() }),
		Polled: ($) => (isIdle($.model) ? $.run(Fetch.make({ id: $.model.id })) : $.model),
	},
	subscriptions: ({ model }) => [isRunning(model) && Subscription.make("poll", Stream.tick(POLL).pipe(Stream.as(Message.Polled())))],
	head: ({ model }) => [Head.title(pageTitle(model))],
	view: (h, model) => pageView(h, model, AgentWorkbench(h, {}), DungeonGame(h, {})),
});
