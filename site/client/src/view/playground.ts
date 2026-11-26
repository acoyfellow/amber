import { Match, Option } from "effect";
import { isLive as isLiveOutcome, type Kill, type Outcome, type Snapshot, type Step, type ToolCall } from "../../../shared/protocol";
import { Message } from "../message";
import { Busy, type Model } from "../model";
import { PRESETS, presetFor } from "../presets";
import { highlight } from "./highlight";
import { button, CARD, DANGER, type H, kilobytes, PRIMARY, pretty, SECONDARY } from "./ui";

type Tone = { readonly label: string; readonly text: string; readonly dot: string };

const toneOf = (outcome: Option.Option<Outcome>): Tone =>
	Option.match(outcome, {
		onNone: () => ({ label: "Not started", text: "text-faint", dot: "bg-line-strong" }),
		onSome: (current) =>
			Match.value(current).pipe(
				Match.tagsExhaustive({
					Waiting: () => ({ label: "Frozen, waiting for you", text: "text-amber", dot: "bg-amber" }),
					Running: () => ({ label: "Running in slices", text: "text-ink", dot: "bg-ink animate-pulse" }),
					Finished: () => ({ label: "Finished", text: "text-ok", dot: "bg-ok" }),
					Failed: () => ({ label: "Failed", text: "text-bad", dot: "bg-bad" }),
				}),
			),
	});

const outcomeOf = (model: Model): Option.Option<Outcome> => Option.flatMap(model.snapshot, (snapshot) => snapshot.outcome);

const isLive = (model: Model): boolean => Option.exists(outcomeOf(model), isLiveOutcome);

const isIdle = Busy.is("Idle");

const busyLabel = (busy: Busy): Option.Option<string> =>
	Busy.match(busy, {
		Idle: () => Option.none(),
		Starting: () => Option.some("Starting a program in the Durable Object"),
		Answering: () => Option.some("Restoring the program and handing it your answer"),
		Killing: () => Option.some("Calling ctx.abort() on the Durable Object"),
	});

const presetTabs = (h: H, model: Model) =>
	h.div.attrs({ role: "tablist", "aria-label": "Example programs" }).class("flex gap-1 rounded-lg bg-raised p-1").children(
		PRESETS.map((preset) =>
			h.button
				.attrs({ type: "button", role: "tab", "aria-selected": String(preset.key === model.preset) })
				.class(
					"min-h-[38px] flex-1 rounded-md px-3 py-1.5 text-[13px] font-medium transition-colors",
					preset.key === model.preset ? "bg-bg text-ink shadow-[0_1px_2px_rgba(0,0,0,0.08)]" : "text-dim hover:text-ink",
				)
				.on("click", Message.PickedPreset({ preset: preset.key }))
				.children(preset.label),
		),
	);

const EDITOR_TEXT = "m-0 border-0 p-3.5 font-mono text-[14px] leading-[1.6] whitespace-pre [grid-area:1/1] [tab-size:2] sm:text-[12.5px]";

const editor = (h: H, model: Model) =>
	h.section.attr("aria-label", "Program").class(CARD, "flex min-w-0 flex-col p-4").children(
		presetTabs(h, model),
		h.p.class("mt-3 text-[13.5px] text-dim sm:min-h-[3em]").children(presetFor(model.preset).blurb),
		h.label.attr("for", "source").class("sr-only").children("Program source (TypeScript)"),
		h.div.class("mt-3 max-h-[300px] min-h-[200px] flex-1 overflow-auto rounded-lg border border-line bg-panel focus-within:border-ink lg:max-h-[480px]").children(
			h.div.class("grid min-h-full min-w-full w-max").children(
				h.pre.attr("aria-hidden", "true").class(EDITOR_TEXT, "pointer-events-none text-ink").children(highlight(h, model.source), "\n"),
				h.textarea
					.id("source")
					.attrs({ rows: String(model.source.split("\n").length + 1), spellcheck: "false", wrap: "off", autocomplete: "off" })
					.value(model.source)
					.class(EDITOR_TEXT, "h-full w-full resize-none overflow-hidden bg-transparent text-transparent caret-ink outline-none selection:bg-info/30")
					.on("input", ({ value }) => Message.EditedSource({ value })),
			),
		),
		h.div.class("mt-3 flex flex-wrap items-center gap-3").children(
			button(h, Option.isSome(model.snapshot) ? "Run again" : "Run it", Message.ClickedRun(), `${PRIMARY} min-h-[42px]`, !isIdle(model.busy)),
			h.span.class("text-[12.5px] text-faint").children("TypeScript, no build step. ", h.code.class("font-mono").children("tool(name, args)"), " is the only way out."),
		),
	);

const stat = (h: H, label: string, value: string, hint: string, highlight = false) =>
	h.div.attr("title", hint).class("min-w-0 rounded-lg border border-line bg-panel px-3 py-2").children(
		h.div.class("text-[11.5px] text-faint").children(label),
		h.div.class("truncate font-mono text-[17px] font-medium", highlight ? "text-amber" : "text-ink").children(value),
	);

const stats = (h: H, snapshot: Snapshot) =>
	h.div.class("grid grid-cols-2 gap-2 sm:grid-cols-4").children(
		stat(h, "Steps", String(snapshot.totalSteps), "Each step is one request or alarm that restored the program, ran it, and saved it again."),
		stat(h, "Objects", String(snapshot.objects), "How many different Durable Object instances have run this one program.", snapshot.objects > 1),
		stat(h, "Kills", String(snapshot.kills.length), "ctx.abort() calls. Memory, the wasm instance and the JS heap are gone; storage stays.", snapshot.kills.length > 0),
		stat(h, "Stored state", kilobytes(snapshot.deltaBytes), "The snapshot delta in Durable Object storage. The base is rebuilt, never stored."),
	);

const askUserQuestion = (call: ToolCall): Option.Option<string> => {
	const match = /"question"\s*:\s*"((?:[^"\\]|\\.)*)"/.exec(call.args);

	return match?.[1] === undefined ? Option.none() : Option.some(match[1].replaceAll('\\"', '"'));
};

const answerCard = (h: H, model: Model, call: ToolCall) => {
	const disabled = !isIdle(model.busy);
	const question = call.name === "ask_user" ? askUserQuestion(call) : Option.none();

	return h.div.class("rounded-lg border border-amber-line bg-amber-soft p-4").children(
		h.p.class("text-[13px] text-dim").children("The program called ", h.code.class("font-mono font-medium text-ink").children(`tool("${call.name}")`), " and froze. Nothing is running now."),
		Option.match(question, {
			onSome: (text) => [
				h.p.class("mt-3 text-[17px] font-medium text-ink").children(text),
				h.div.class("mt-3 flex gap-2").children(
					button(h, "Yes", Message.ClickedQuickAnswer({ answer: "true" }), `${PRIMARY} min-h-[42px]`, disabled),
					button(h, "No", Message.ClickedQuickAnswer({ answer: "false" }), `${SECONDARY} min-h-[42px]`, disabled),
				),
			],
			onNone: () => [
				h.pre.class("mt-3 max-h-40 overflow-auto rounded-md bg-bg/70 p-3 font-mono text-[12px] text-dim").children(pretty(call.args)),
				h.form.class("mt-3").on("submit", Message.SubmittedAnswer()).children(
					h.label.attr("for", "answer").class("text-[12.5px] font-medium text-dim").children("What tool() returns (JSON)"),
					h.textarea
						.id("answer")
						.attrs({ rows: "6", spellcheck: "false" })
						.value(model.answerDraft)
						.class("mt-1.5 w-full rounded-md border border-line-strong bg-bg p-2.5 font-mono text-[12px] text-ink outline-none focus:border-ink")
						.on("input", ({ value }) => Message.EditedAnswer({ value })),
					h.button.attr("type", "submit").disabled(disabled).class(PRIMARY, "mt-2 min-h-[42px]").children("Send answer"),
				),
			],
		}),
	);
};

const runningCard = (h: H) =>
	h.div.class("rounded-lg border border-line bg-panel p-4 text-[13.5px] text-dim").children(
		"The loop ran out of its tick budget, so it was frozen mid-iteration. An alarm restores it every 120 ms for the next slice. Kill it whenever you like.",
	);

const brag = (h: H, snapshot: Option.Option<Snapshot>) =>
	Option.match(Option.filter(snapshot, (shown) => shown.kills.length > 0), {
		onNone: () => null,
		onSome: (shown) =>
			h.p.id("brag").class("mb-3 text-[15px] font-semibold text-amber").children(
				`You killed the Durable Object ${shown.kills.length} ${shown.kills.length === 1 ? "time" : "times"}. ${shown.objects} different objects ran this one program. It never noticed.`,
			),
	});

const finishedCard = (h: H, model: Model, result: string) =>
	h.div.class("rounded-lg border border-line bg-panel p-4").children(
		brag(h, model.snapshot),
		h.p.class("text-[13px] text-dim").children("The program's last expression:"),
		h.pre.class("mt-2 max-h-48 overflow-auto font-mono text-[12px] text-ink").children(pretty(result)),
	);

const failedCard = (h: H, reason: string) =>
	h.div.class("rounded-lg border border-bad-line bg-bad-soft p-4").children(h.pre.class("font-mono text-[12px] whitespace-pre-wrap text-bad").children(reason));

const outcomeCard = (h: H, model: Model, outcome: Outcome) =>
	Match.value(outcome).pipe(
		Match.tagsExhaustive({
			Waiting: ({ call }) => answerCard(h, model, call),
			Running: () => runningCard(h),
			Finished: ({ result }) => finishedCard(h, model, result),
			Failed: ({ reason }) => failedCard(h, reason),
		}),
	);

const triggerLabel = (step: Step): string => {
	if (step.trigger === "start") return "start";

	if (step.trigger === "alarm") return "alarm";

	return `answer ${Option.getOrElse(step.answer, () => "").replaceAll(/\s+/g, " ").slice(0, 28)}`;
};

const stepTag = (step: Step): string =>
	Match.value(step.outcome).pipe(
		Match.tagsExhaustive({
			Waiting: ({ call }) => `froze at tool("${call.name}")`,
			Running: () => "slice",
			Finished: () => "finished",
			Failed: () => "failed",
		}),
	);

const killRow = (h: H, kill: Kill) =>
	h.li.class("flex items-center gap-2 py-1.5 pl-1 text-[12.5px] text-bad").children(
		h.span.class("font-mono").children("✕"),
		h.span.children("killed object ", h.code.class("font-mono").children(kill.object), " with ctx.abort()"),
	);

const stepRow = (h: H, step: Step, previous: Option.Option<Step>) => {
	const newObject = Option.exists(previous, (before) => before.object !== step.object);

	return h.li.class("border-t border-line py-2 first:border-t-0").children(
		h.div.class("grid grid-cols-[2.2rem_minmax(0,1fr)] items-baseline gap-x-2 gap-y-0.5 text-[12.5px] sm:grid-cols-[2.2rem_minmax(0,1fr)_auto]").children(
			h.span.class("font-mono text-faint").children(`#${step.n}`),
			h.span.class("truncate").children(h.span.class("text-faint").children(`${triggerLabel(step)} → `), h.span.class("text-ink").children(stepTag(step))),
			h.span.class("col-start-2 flex items-center gap-2 font-mono text-[11.5px] text-faint sm:col-start-auto").children(
				step.deltaBytes > 0 && h.span.children(kilobytes(step.deltaBytes)),
				h.span
					.attr("title", newObject ? "A different Durable Object instance than the step before" : "Durable Object instance")
					.class("rounded px-1.5 py-px", newObject ? "bg-amber-soft text-amber" : "bg-raised")
					.children(step.object),
				h.span.children(`${step.ms} ms`),
			),
		),
		step.logs.length > 0 &&
			h.pre.class("mt-1 ml-[2.7rem] font-mono text-[11.5px] break-words whitespace-pre-wrap text-dim").children(step.logs.map((line) => `› ${line}`).join("\n")),
	);
};

const timeline = (h: H, snapshot: Snapshot) => {
	const rows = snapshot.steps.flatMap((step, index) => {
		const kills = snapshot.kills.filter((kill) => kill.afterStep === step.n);

		return [stepRow(h, step, Option.fromNullishOr(snapshot.steps[index - 1])), ...kills.map((kill) => killRow(h, kill))];
	});

	const hidden = snapshot.totalSteps - snapshot.steps.length;

	return h.div.class("min-h-0").children(
		h.h3.class("mb-1 text-[12.5px] font-medium text-faint").children(hidden > 0 ? `Timeline (last ${snapshot.steps.length} of ${snapshot.totalSteps} steps)` : "Timeline"),
		h.ol.class("max-h-[340px] overflow-y-auto pr-1").children(rows),
	);
};

const emptyState = (h: H) =>
	h.div.class("flex flex-1 flex-col items-center justify-center rounded-lg border border-dashed border-line-strong p-8 text-center").children(
		h.p.class("font-medium").children("Pick an example and run it."),
		h.p.class("mt-1 max-w-sm text-[13.5px] text-dim").children(
			"It runs in a Durable Object until it calls tool(). Then the whole program is saved, the object can die, and your answer resumes it on another.",
		),
	);

const inspector = (h: H, model: Model) => {
	const tone = toneOf(outcomeOf(model));
	const pending = busyLabel(model.busy);

	return h.section.attr("aria-label", "Durable Object").class(CARD, "flex min-w-0 flex-col gap-4 p-4").children(
		h.div.class("flex flex-wrap items-center gap-3").children(
			h.span.id("state").attr("aria-live", "polite").class("flex items-center gap-2 text-[14px] font-medium", tone.text).children(
				h.i.attr("aria-hidden", "true").class("size-2 rounded-full", tone.dot),
				tone.label,
			),
			h.div.class("grid w-full grid-cols-2 gap-2 sm:ml-auto sm:flex sm:w-auto").children(
				button(h, "New program", Message.ClickedNew(), `${SECONDARY} min-h-[38px] text-[13px]`, Option.isNone(model.snapshot)),
				button(h, "Kill the Durable Object", Message.ClickedKill(), `${DANGER} min-h-[38px] text-[13px]`, !isLive(model) || !isIdle(model.busy)),
			),
		),
		Option.match(model.snapshot, {
			onNone: () => emptyState(h),
			onSome: (snapshot) => [
				stats(h, snapshot),
				Option.match(snapshot.outcome, { onNone: () => null, onSome: (outcome) => outcomeCard(h, model, outcome) }),
				timeline(h, snapshot),
			],
		}),
		Option.match(pending, {
			onNone: () => null,
			onSome: (text) =>
				h.p.attr("role", "status").class("flex items-center gap-2 text-[12.5px] text-dim").children(
					h.span.class("size-3 animate-spin rounded-full border-[1.5px] border-line-strong border-t-ink"),
					text,
				),
		}),
		Option.match(model.notice, {
			onNone: () => null,
			onSome: (text) => h.p.attr("role", "alert").class("text-[12.5px] text-bad").children(text),
		}),
	);
};

export const playground = (h: H, model: Model) =>
	h.div.class("grid grid-cols-1 gap-4 lg:grid-cols-[minmax(0,1fr)_minmax(0,1fr)] [&>*]:min-w-0").children(editor(h, model), inspector(h, model));
