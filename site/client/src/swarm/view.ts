import type { Html } from "@effect/ui/html";
import { Option } from "effect";
import { CAREFUL_AGENT, isEscalated, isPass, QUICK_AGENT, type SwarmItem, type SwarmRun } from "../../../shared/swarm";
import { code, eyebrow, inline, link, PRIMARY, REPO, SECONDARY, sectionTitle } from "../view/ui";
import { isSwarmRunning, SwarmMessage, type SwarmModel, SwarmPhase } from "./app";

type B = Html.H<SwarmMessage>;

const POST = "https://coey.dev/write-the-system";

const header = (h: B) =>
	h.header.class("sticky top-0 z-10 border-b border-line bg-bg/85 backdrop-blur").children(
		h.div.class("mx-auto flex h-14 max-w-5xl items-center gap-3 px-5").children(
			h.a.attr("href", "/").class("flex items-center gap-2.5").children(
				h.img.attrs({ src: "/favicon.svg", alt: "", width: "24", height: "24" }),
				h.span.class("text-[15px] font-semibold tracking-[-0.01em]").children("amber"),
			),
			h.nav.attr("aria-label", "Pages").class("ml-auto flex items-center gap-1 text-[13.5px]").children(
				link(h, "Playground", "/", "rounded-md px-2.5 py-1.5 text-dim hover:text-ink"),
				link(h, "Benchmarks", "/benchmarks", "rounded-md px-2.5 py-1.5 text-dim hover:text-ink"),
				link(h, "GitHub", REPO, `${SECONDARY} ml-2 h-8 text-[13px]`),
			),
		),
	);

const role = (h: B, name: string, what: string, cannot: string) =>
	h.div.class("rounded-xl border border-line bg-panel p-4").children(
		h.p.class("text-[15px] font-semibold").children(name),
		h.p.class("mt-1 text-[14px] text-dim").children(what),
		h.p.class("mt-2 text-[12.5px] text-faint").children(`Cannot: ${cannot}`),
	);

const roles = (h: B) =>
	h.section.class("mx-auto max-w-5xl px-5 py-6").children(
		sectionTitle(h, "shape", "The shape", "Three parts. Each can only do its own job.", "Agents decide. The orchestrator routes. The verifier judges. Nothing counts until the verifier says so."),
		h.div.class("grid grid-cols-1 gap-3 md:grid-cols-3").children(
			role(h, "Agents", "Tiny amber programs. Each reads one input, decides, and stops. If it is not sure, it pauses at tool().", "see other agents or the answer key"),
			role(h, "Orchestrator", "Starts agents, passes messages, answers pauses. It holds every saved pause, so it can resume or fork any of them.", "edit an agent or the verifier"),
			role(h, "Verifier", "A fixed answer key outside the loop. It says pass or reject for each decision.", "be changed by anything inside the loop"),
		),
	);

const agents = (h: B) =>
	h.section.class("mx-auto max-w-5xl px-5 py-6").children(
		sectionTitle(
			h,
			"agents",
			"The agents",
			"Two programs, no model",
			"The quick agent knows a few words. When none match, it does not guess. It pauses and asks up. The careful agent handles what is left. Both are plain rules here, so this page spends no AI budget. In the real run, the careful agent is a model.",
		),
		h.div.class("grid grid-cols-1 gap-3 md:grid-cols-2 [&>*]:min-w-0").children(
			h.div.children(h.p.class("mb-1.5 text-[13px] font-medium").children("Quick agent"), code(h, QUICK_AGENT)),
			h.div.children(h.p.class("mb-1.5 text-[13px] font-medium").children("Careful agent"), code(h, CAREFUL_AGENT)),
		),
	);

const badge = (h: B, item: SwarmItem) =>
	h.span.class("rounded px-1.5 py-0.5 font-mono text-[12px]", isPass(item.verdict) ? "text-ok" : "bg-bad-soft text-bad").children(isPass(item.verdict) ? "pass" : "reject");

const row = (h: B, openIndex: Option.Option<number>, item: SwarmItem, index: number) => {
	const open = Option.contains(openIndex, index);

	return h.li.class("border-b border-line last:border-b-0").children(
		h.button
			.attr("type", "button")
			.class("flex w-full flex-wrap items-center gap-3 px-3 py-2.5 text-left hover:bg-raised")
			.on("click", SwarmMessage.ClickedItem({ index }))
			.children(
				h.span.class("min-w-0 flex-1 text-[14px]").children(`"${item.note}"`),
				h.span.class("font-mono text-[12.5px] text-dim").children(isEscalated(item.route) ? "quick paused, careful decided" : "quick decided"),
				h.span.class("w-16 font-mono text-[13px]").children(item.label),
				badge(h, item),
			),
		open && h.ol.class("space-y-1 bg-panel px-5 py-3 font-mono text-[12.5px] text-dim").children(item.events.map((event) => h.li.children(event))),
	);
};

const results = (h: B, run: SwarmRun, open: Option.Option<number>) =>
	h.div.class("mt-4 space-y-3").children(
		h.div.class("grid grid-cols-2 gap-3 sm:grid-cols-4").children(
			[
				[`${run.passed} of ${run.items.length}`, "passed the verifier"],
				[String(run.pauses), "agents paused and asked up"],
				[String(run.programs), "amber programs ran"],
				[run.ms > 0 ? `${run.ms} ms` : "n/a", run.ms > 0 ? "for the whole swarm" : "Workers clock did not advance"],
			].map(([n, label]) =>
				h.div.class("rounded-xl border border-line p-3").children(
					h.p.class("font-mono text-[22px] font-semibold").children(n ?? ""),
					h.p.class("text-[12.5px] text-dim").children(label ?? ""),
				),
			),
		),
		h.p.class("text-[13px] text-faint").children("Click a note to see every message for it."),
		h.ul.class("rounded-xl border border-line").children(run.items.map((item, index) => row(h, open, item, index))),
	);

const demo = (h: B, model: SwarmModel) =>
	h.section.class("mx-auto max-w-5xl px-5 py-6").children(
		sectionTitle(
			h,
			"run",
			"Try it",
			"12 notes, one agent each",
			"Each note gets its own quick agent, all at once, on this Worker. The orchestrator answers the pauses. The verifier checks the result against a key the agents never see.",
		),
		h.div.class("flex flex-wrap items-center gap-3").children(
			h.button
				.attr("type", "button")
				.disabled(isSwarmRunning(model.phase))
				.class(PRIMARY, "h-10 px-4")
				.on("click", SwarmMessage.ClickedRun())
				.children(SwarmPhase.match(model.phase, { Idle: () => "Run the swarm", Running: () => "Running…", Done: () => "Run again", Failed: () => "Try again" })),
		),
		SwarmPhase.match(model.phase, {
			Idle: () => null,
			Running: () => null,
			Done: ({ run, open }) => results(h, run, open),
			Failed: ({ reason }) => h.p.class("mt-3 text-[13px] text-bad").children(`Run failed: ${reason}`),
		}),
	);

const real = (h: B) =>
	h.section.class("mx-auto max-w-5xl px-5 py-6").children(
		sectionTitle(
			h,
			"real",
			"The real run",
			"Same shape, 500 configs, real models",
			"A model wrote one program. The program did the rules and sent all 500 notes to Clef, a small classifier, in one pause. The answer key stayed outside.",
		),
		h.div.class("grid grid-cols-1 gap-3 md:grid-cols-2").children(
			h.div.class("rounded-xl border border-line p-4").children(
				h.p.class("text-[13px] text-dim").children("A model does every item"),
				h.p.class("mt-1 font-mono text-[20px] font-semibold").children("478 / 500"),
				h.p.class("text-[13px] text-dim").children("about 131,000 tokens, 50 calls"),
			),
			h.div.class("rounded-xl border border-amber-line bg-amber-soft p-4").children(
				h.p.class("text-[13px] text-dim").children("A program plus Clef"),
				h.p.class("mt-1 font-mono text-[20px] font-semibold").children("489 / 500"),
				h.p.class("text-[13px] text-dim").children("about 5,500 tokens, 1 call"),
			),
		),
		h.p.class("mt-3 text-[14px] text-dim").children(
			"Then I tried the ladder on this page: send only the notes Clef was unsure about up to the big model. It did not help. All 11 misses were notes Clef got wrong but was sure about, so nothing caught them. Sending more notes up made it worse: 127 sent up, 4 fixed, 15 broken.",
		),
		h.p.class("mt-3 text-[14px]").children(link(h, "Read the write-up", POST, "underline")),
	);

const limits = (h: B) =>
	h.section.class("mx-auto max-w-5xl px-5 py-10").children(
		sectionTitle(h, "limits", "Read this first", "What this page is and isn't", ""),
		h.ul.class("list-disc space-y-2 pl-5 text-[14px] text-dim").children(
			h.li.children("The agents here are plain rules, so the demo is free and the same every time. The rejected note is real: the rules miss it."),
			h.li.children("The pause is real. The quick agent stops at ", inline(h, 'tool("ask_up")'), ", amber saves it, and the orchestrator resumes it with the careful agent's answer."),
			h.li.children("Each agent uses memory storage for the demo, so the pauses live only for the request. In production they would live in a Durable Object."),
			h.li.children("A pause only helps when the agent knows it is unsure. Confident mistakes pass through every ladder."),
		),
	);

export const swarmView = (h: B, model: SwarmModel) =>
	h.div.class("min-h-full").children(
		header(h),
		h.main.children(
			h.section.class("mx-auto max-w-5xl px-5 pt-12 pb-6").children(
				eyebrow(h, "A primitive"),
				h.h1.class("mt-3 text-[34px] leading-[1.1] font-semibold tracking-[-0.03em] sm:text-[44px]").children("A swarm of small deciders."),
				h.p.class("mt-4 max-w-2xl text-[16px] text-dim").children(
					"An amber agent does not have to be a chatbot. It can be a tiny program that makes one decision and stops. When it is not sure, it pauses and asks. Something outside routes the question and checks the answer.",
				),
			),
			roles(h),
			demo(h, model),
			agents(h),
			real(h),
			limits(h),
		),
	);
