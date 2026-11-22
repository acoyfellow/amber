import { Option } from "effect";
import type { Document, Html, HtmlBuilder } from "foldkit/html";
import { CAREFUL_AGENT, isEscalated, isPass, QUICK_AGENT, type SwarmItem, type SwarmRun } from "../../../shared/swarm";
import { code, eyebrow, inline, link, PRIMARY, REPO, SECONDARY, sectionTitle } from "../view/ui";
import { isSwarmRunning, SwarmMessage, type SwarmModel, SwarmPhase } from "./app";

type B = HtmlBuilder<SwarmMessage>;

const POST = "https://coey.dev/write-the-system";

const header = (h: B): Html =>
	h.header(
		[h.Class("sticky top-0 z-10 border-b border-line bg-bg/85 backdrop-blur")],
		[
			h.div(
				[h.Class("mx-auto flex h-14 max-w-5xl items-center gap-3 px-5")],
				[
					h.a([h.Href("/"), h.Class("flex items-center gap-2.5")], [h.img([h.Src("/favicon.svg"), h.Alt(""), h.Width("24"), h.Height("24")]), h.span([h.Class("text-[15px] font-semibold tracking-[-0.01em]")], ["amber"])]),
					h.nav(
						[h.Class("ml-auto flex items-center gap-1 text-[13.5px]"), h.AriaLabel("Pages")],
						[link(h, "Playground", "/", "rounded-md px-2.5 py-1.5 text-dim hover:text-ink"), link(h, "Benchmarks", "/benchmarks", "rounded-md px-2.5 py-1.5 text-dim hover:text-ink"), link(h, "GitHub", REPO, `${SECONDARY} ml-2 h-8 text-[13px]`)],
					),
				],
			),
		],
	);

const role = (h: B, name: string, what: string, cannot: string): Html =>
	h.div(
		[h.Class("rounded-xl border border-line bg-panel p-4")],
		[h.p([h.Class("text-[15px] font-semibold")], [name]), h.p([h.Class("mt-1 text-[14px] text-dim")], [what]), h.p([h.Class("mt-2 text-[12.5px] text-faint")], [`Cannot: ${cannot}`])],
	);

const roles = (h: B): Html =>
	h.section(
		[h.Class("mx-auto max-w-5xl px-5 py-6")],
		[
			sectionTitle(h, "shape", "The shape", "Three parts. Each can only do its own job.", "Agents decide. The orchestrator routes. The verifier judges. Nothing counts until the verifier says so."),
			h.div(
				[h.Class("grid grid-cols-1 gap-3 md:grid-cols-3")],
				[
					role(h, "Agents", "Tiny amber programs. Each reads one input, decides, and stops. If it is not sure, it pauses at tool().", "see other agents or the answer key"),
					role(h, "Orchestrator", "Starts agents, passes messages, answers pauses. It holds every saved pause, so it can resume or fork any of them.", "edit an agent or the verifier"),
					role(h, "Verifier", "A fixed answer key outside the loop. It says pass or reject for each decision.", "be changed by anything inside the loop"),
				],
			),
		],
	);

const agents = (h: B): Html =>
	h.section(
		[h.Class("mx-auto max-w-5xl px-5 py-6")],
		[
			sectionTitle(h, "agents", "The agents", "Two programs, no model", "The quick agent knows a few words. When none match, it does not guess. It pauses and asks up. The careful agent handles what is left. Both are plain rules here, so this page spends no AI budget. In the real run, the careful agent is a model."),
			h.div(
				[h.Class("grid grid-cols-1 gap-3 md:grid-cols-2 [&>*]:min-w-0")],
				[
					h.div([], [h.p([h.Class("mb-1.5 text-[13px] font-medium")], ["Quick agent"]), code(h, QUICK_AGENT)]),
					h.div([], [h.p([h.Class("mb-1.5 text-[13px] font-medium")], ["Careful agent"]), code(h, CAREFUL_AGENT)]),
				],
			),
		],
	);

const badge = (h: B, item: SwarmItem): Html =>
	h.span([h.Class(`rounded px-1.5 py-0.5 font-mono text-[12px] ${isPass(item.verdict) ? "text-ok" : "bg-bad-soft text-bad"}`)], [isPass(item.verdict) ? "pass" : "reject"]);

const row = (h: B, openIndex: Option.Option<number>, item: SwarmItem, index: number): Html => {
	const open = Option.contains(openIndex, index);

	return h.li(
		[h.Class("border-b border-line last:border-b-0")],
		[
			h.button(
				[h.Type("button"), h.Class("flex w-full flex-wrap items-center gap-3 px-3 py-2.5 text-left hover:bg-raised"), h.OnClick(SwarmMessage.ClickedItem({ index }))],
				[
					h.span([h.Class("min-w-0 flex-1 text-[14px]")], [`"${item.note}"`]),
					h.span([h.Class("font-mono text-[12.5px] text-dim")], [isEscalated(item.route) ? "quick paused, careful decided" : "quick decided"]),
					h.span([h.Class("w-16 font-mono text-[13px]")], [item.label]),
					badge(h, item),
				],
			),
			open ? h.ol([h.Class("space-y-1 bg-panel px-5 py-3 font-mono text-[12.5px] text-dim")], item.events.map((event) => h.li([], [event]))) : h.span([], []),
		],
	);
};

const results = (h: B, run: SwarmRun, open: Option.Option<number>): Html =>
	h.div(
		[h.Class("mt-4 space-y-3")],
		[
			h.div(
				[h.Class("grid grid-cols-2 gap-3 sm:grid-cols-4")],
				[
					[`${run.passed} of ${run.items.length}`, "passed the verifier"],
					[String(run.pauses), "agents paused and asked up"],
					[String(run.programs), "amber programs ran"],
					[`${run.ms} ms`, "for the whole swarm"],
				].map(([n, label]) => h.div([h.Class("rounded-xl border border-line p-3")], [h.p([h.Class("font-mono text-[22px] font-semibold")], [n ?? ""]), h.p([h.Class("text-[12.5px] text-dim")], [label ?? ""])])),
			),
			h.p([h.Class("text-[13px] text-faint")], ["Click a note to see every message for it."]),
			h.ul([h.Class("rounded-xl border border-line")], run.items.map((item, index) => row(h, open, item, index))),
		],
	);

const demo = (h: B, model: SwarmModel): Html =>
	h.section(
		[h.Class("mx-auto max-w-5xl px-5 py-6")],
		[
			sectionTitle(h, "run", "Try it", "12 notes, one agent each", "Each note gets its own quick agent, all at once, on this Worker. The orchestrator answers the pauses. The verifier checks the result against a key the agents never see."),
			h.div(
				[h.Class("flex flex-wrap items-center gap-3")],
				[
					h.button(
						[h.Type("button"), h.Disabled(isSwarmRunning(model.phase)), h.Class(`${PRIMARY} h-10 px-4`), h.OnClick(SwarmMessage.ClickedRun())],
						[SwarmPhase.match(model.phase, { Idle: () => "Run the swarm", Running: () => "Running…", Done: () => "Run again", Failed: () => "Try again" })],
					),
				],
			),
			SwarmPhase.match(model.phase, {
				Idle: () => h.span([], []),
				Running: () => h.span([], []),
				Done: ({ run, open }) => results(h, run, open),
				Failed: ({ reason }) => h.p([h.Class("mt-3 text-[13px] text-bad")], [`Run failed: ${reason}`]),
			}),
		],
	);

const real = (h: B): Html =>
	h.section(
		[h.Class("mx-auto max-w-5xl px-5 py-6")],
		[
			sectionTitle(h, "real", "The real run", "Same shape, 500 configs, real models", "A model wrote one program. The program did the rules and sent all 500 notes to Clef, a small classifier, in one pause. The answer key stayed outside."),
			h.div(
				[h.Class("grid grid-cols-1 gap-3 md:grid-cols-2")],
				[
					h.div([h.Class("rounded-xl border border-line p-4")], [h.p([h.Class("text-[13px] text-dim")], ["A model does every item"]), h.p([h.Class("mt-1 font-mono text-[20px] font-semibold")], ["478 / 500"]), h.p([h.Class("text-[13px] text-dim")], ["about 131,000 tokens, 50 calls"])]),
					h.div([h.Class("rounded-xl border border-amber-line bg-amber-soft p-4")], [h.p([h.Class("text-[13px] text-dim")], ["A program plus Clef"]), h.p([h.Class("mt-1 font-mono text-[20px] font-semibold")], ["489 / 500"]), h.p([h.Class("text-[13px] text-dim")], ["about 5,500 tokens, 1 call"])]),
				],
			),
			h.p([h.Class("mt-3 text-[14px] text-dim")], ["Then I tried the ladder on this page: send only the notes Clef was unsure about up to the big model. It did not help. All 11 misses were notes Clef got wrong but was sure about, so nothing caught them. Sending more notes up made it worse: 127 sent up, 4 fixed, 15 broken."]),
			h.p([h.Class("mt-3 text-[14px]")], [link(h, "Read the write-up", POST, "underline")]),
		],
	);

const limits = (h: B): Html =>
	h.section(
		[h.Class("mx-auto max-w-5xl px-5 py-10")],
		[
			sectionTitle(h, "limits", "Read this first", "What this page is and isn't", ""),
			h.ul(
				[h.Class("list-disc space-y-2 pl-5 text-[14px] text-dim")],
				[
					h.li([], ["The agents here are plain rules, so the demo is free and the same every time. The rejected note is real: the rules miss it."]),
					h.li([], ["The pause is real. The quick agent stops at ", inline(h, "tool(\"ask_up\")"), ", amber saves it, and the orchestrator resumes it with the careful agent's answer."]),
					h.li([], ["Each agent uses memory storage for the demo, so the pauses live only for the request. In production they would live in a Durable Object."]),
					h.li([], ["A pause only helps when the agent knows it is unsure. Confident mistakes pass through every ladder."]),
				],
			),
		],
	);

export const swarmView = (model: SwarmModel, h: B): Document => ({
	title: "amber · swarm",
	body: h.div(
		[h.Class("min-h-full")],
		[
			header(h),
			h.main(
				[],
				[
					h.section(
						[h.Class("mx-auto max-w-5xl px-5 pt-12 pb-6")],
						[
							eyebrow(h, "A primitive"),
							h.h1([h.Class("mt-3 text-[34px] leading-[1.1] font-semibold tracking-[-0.03em] sm:text-[44px]")], ["A swarm of small deciders."]),
							h.p(
								[h.Class("mt-4 max-w-2xl text-[16px] text-dim")],
								["An amber agent does not have to be a chatbot. It can be a tiny program that makes one decision and stops. When it is not sure, it pauses and asks. Something outside routes the question and checks the answer."],
							),
						],
					),
					roles(h),
					demo(h, model),
					agents(h),
					real(h),
					limits(h),
				],
			),
		],
	),
});
