import type { View } from "@effect/ui";
import { Option } from "effect";
import { isWaiting } from "../../../shared/protocol";
import { Message } from "../message";
import type { Model, PlayTab } from "../model";
import { playground } from "./playground";
import { CARD, code, eyebrow, type H, inline, link, type Node, PRIMARY, REPO, SECONDARY, sectionTitle } from "./ui";

const PSYCHOSCRIPT = "https://psychoscript.com";

const INSTALL_SNIPPET = `npm install github:acoyfellow/amber effect`;

const USE_SNIPPET = `import { DurableObject } from "cloudflare:workers";
import { Schema } from "effect";
import { DurableScript, durableObjectStorage, external, read, write } from "@acoyfellow/amber";
import wasm from "@acoyfellow/amber/dq.wasm";

export class ReleaseRoom extends DurableObject<Env> {
  script = new DurableScript({
    programId: this.ctx.id.toString(),
    storage: durableObjectStorage(this.ctx.storage),
    wasm,
    tools: {
      check: read(Schema.Struct({ run: Schema.Array(Schema.String) }), runChecks),
      deploy: write(Schema.Struct({ target: Schema.String }), (args, { key }) => deploy(args, key)),
      approve: external(Schema.Struct({ target: Schema.String, command: Schema.String }), { timeoutMs: 86_400_000 }),
    },
    gate: (plan) => (plan.tool === "deploy" ? { hold: "needs reviewer" } : { allow: true }),
  });

  run(source: string) { return this.script.run(source); }
  answer(token: string, value: unknown) { return this.script.answer(token, value); }
  override alarm() { return this.script.alarm(); }
}`;

const header = (h: H) =>
	h.header.class("sticky top-0 z-10 border-b border-line bg-bg/85 backdrop-blur").children(
		h.div.class("mx-auto flex h-14 max-w-6xl items-center gap-2 px-4 sm:gap-3 sm:px-5").children(
			h.a.attr("href", "/").class("flex items-center gap-2").children(
				h.img.attrs({ src: "/brand/amber-mark.svg", alt: "", width: "26", height: "26" }),
				h.span.class("text-[15px] font-semibold tracking-[-0.01em]").children("amber"),
			),
			h.nav.attr("aria-label", "Sections").class("ml-auto flex items-center gap-0.5 text-[13px] sm:gap-1 sm:text-[13.5px]").children(
				link(h, "How it fits", "#use", "hidden rounded-md px-2.5 py-1.5 text-dim hover:text-ink md:inline"),
				link(h, "Try it", "#play", "hidden rounded-md px-2.5 py-1.5 text-dim hover:text-ink sm:inline"),
				link(h, "When to use", "#compare", "hidden rounded-md px-2.5 py-1.5 text-dim hover:text-ink lg:inline"),
				link(h, "Swarm", "/swarm", "rounded-md px-2 py-1.5 text-dim hover:text-ink sm:px-2.5"),
				link(h, "Benchmarks", "/benchmarks", "rounded-md px-2 py-1.5 text-dim hover:text-ink sm:px-2.5"),
				link(h, "Brand", "/brand/", "hidden rounded-md px-2 py-1.5 text-dim hover:text-ink sm:inline sm:px-2.5"),
				link(h, "GitHub", REPO, `${SECONDARY} ml-1 h-8 px-2.5 text-[12.5px] sm:ml-2 sm:px-3 sm:text-[13px]`),
			),
		),
	);

const hero = <R>(h: H, agent: View.Content<Message, R>) =>
	h.section.class("mx-auto grid max-w-6xl grid-cols-1 items-start gap-8 px-4 pt-10 pb-14 sm:px-5 lg:grid-cols-[minmax(0,0.82fr)_minmax(0,1.18fr)] lg:items-center lg:gap-12 lg:pt-16 lg:pb-20 [&>*]:min-w-0").children(
		h.div.children(
			eyebrow(h, "Open source · Cloudflare Durable Objects"),
			h.h1.class("mt-3 text-[38px] leading-[1.06] font-semibold tracking-[-0.03em] sm:text-[52px]").children("Pause code your agent wrote."),
			h.p.class("mt-4 max-w-lg text-[16px] leading-relaxed text-dim sm:text-[17px]").children(
				"Your agent writes one script and turns off. Your outer state machine gates every write, freezes the running stack to SQLite, and resumes on the exact same line—even after a server kill.",
			),
			h.div.class("mt-7 flex flex-wrap gap-3").children(
				link(h, "Get started", "#use", `${PRIMARY} h-10 px-4`),
				link(h, "Try the sandbox", "#play", `${SECONDARY} h-10 px-4`),
			),
		),
		h.div.class("min-w-0").children(agent),
	);

const pillar = (h: H, tag: string, title: string, body: string) =>
	h.div.class(CARD, "p-5").children(
		h.span.class("font-mono text-[11.5px] text-amber uppercase").children(tag),
		h.h3.class("mt-1.5 text-[15.5px] font-semibold").children(title),
		h.p.class("mt-1.5 text-[14px] leading-relaxed text-dim").children(body),
	);

const useSection = (h: H) =>
	h.section.class("mx-auto max-w-6xl border-t border-line px-4 py-14 sm:px-5 sm:py-20").children(
		sectionTitle(
			h,
			"use",
			"How it fits",
			"Outer state machine, inner agent script",
			"Your host owns the hard states, write approvals, and alarms. amber runs the agent's dynamic script inside and returns one of 4 typed outcomes: Running, Waiting, Finished, or Failed.",
		),
		h.div.class("grid grid-cols-1 gap-4 md:grid-cols-3 [&>*]:min-w-0").children(
			pillar(
				h,
				"Freeze, don't replay",
				"Saves the live call stack",
				"Packs variables, loops, and closures into a few KB of SQLite instead of re-running code from line 1. Math.random() and branches stay exact.",
			),
			pillar(
				h,
				"Hard boundaries",
				"Gate writes, fork paused runs",
				"Every write tool saves first with an idempotency key and can pause in gate(). Fork any paused snapshot to test a branch without real side effects.",
			),
			pillar(
				h,
				"Normal JavaScript",
				"Works with what models write",
				"async/await, Promise.all, .map()/.forEach()/.filter(), top-level return, and bare { a, b: 1 } objects all pause and survive server kills.",
			),
		),
		h.div.class("mt-6 space-y-3").children(code(h, INSTALL_SNIPPET), code(h, USE_SNIPPET)),
	);

const tabButton = (h: H, current: PlayTab, tab: PlayTab, label: string) =>
	h.button
		.attr("type", "button")
		.on("click", Message.PickedPlayTab({ tab }))
		.class(
			"inline-flex h-9 items-center rounded-md px-3.5 text-[13.5px] font-medium transition",
			current === tab ? "bg-ink text-bg shadow-xs" : "text-dim hover:text-ink",
		)
		.children(label);

const receiptPill = (h: H, stat: string, label: string, href: string) =>
	h.a.attr("href", href).class(CARD, "group flex items-baseline justify-between gap-3 px-4 py-3.5 transition hover:border-amber-line").children(
		h.div.children(
			h.p.class("font-mono text-[15px] font-semibold text-ink group-hover:text-amber").children(stat),
			h.p.class("mt-0.5 text-[13px] text-dim").children(label),
		),
		h.span.class("font-mono text-[12px] text-faint group-hover:text-amber").children("→"),
	);

const playSection = <R>(h: H, model: Model, dungeon: View.Content<Message, R>) =>
	h.section.class("mx-auto max-w-6xl border-t border-line px-4 py-14 sm:px-5 sm:py-20").children(
		h.div.class("mb-6 flex flex-wrap items-end justify-between gap-4").children(
			h.div.class("max-w-xl").children(
				eyebrow(h, "Try it yourself"),
				h.h2.attr("id", "play").class("mt-2 scroll-mt-20 text-[26px] leading-[1.15] font-semibold tracking-[-0.025em] sm:text-[32px]").children("Kill the server mid-run"),
				h.p.class("mt-2 text-[15px] text-dim").children(
					model.playTab === "dungeon"
						? "A 5-floor RPG in one 70-line while loop (instead of ~25 hand-coded restart states). Hit Kill server mid-fight and keep playing."
						: "Edit and run any JavaScript on a live Cloudflare Durable Object. Freeze on tool(), kill the isolate, or watch a long loop slice itself.",
				),
			),
			h.div.class("inline-flex rounded-lg border border-line bg-panel p-1").children(
				tabButton(h, model.playTab, "dungeon", "5-floor Dungeon"),
				tabButton(h, model.playTab, "repl", "Code REPL"),
			),
		),
		model.playTab === "dungeon" ? h.div.class("mx-auto max-w-3xl").children(dungeon) : h.div.attr("id", "playground").children(playground(h, model)),
		h.div.class("mt-8 grid grid-cols-1 gap-3 sm:grid-cols-3 [&>*]:min-w-0").children(
			receiptPill(h, "40 / 40 AI scripts", "Gemma 4 + gpt-oss pause & finish cleanly", "/swarm"),
			receiptPill(h, "1 turn · 37k tokens", "vs 2.8 turns · 89k in Pi coding agent", `${REPO}/tree/site/examples/pi`),
			receiptPill(h, "7,346 crashes · 0 bugs", "Kill-fuzz & Workflows comparison", "/benchmarks"),
		),
	);

type CompareEntry = { readonly need: string; readonly tool: Node; readonly why: string; readonly highlight?: boolean };

const compareEntries = (h: H): ReadonlyArray<CompareEntry> => [
	{
		need: "You wrote the workflow yourself",
		tool: "Workflows, Agents SDK, or a plain DO",
		why: "Skip amber. Hand-written code runs straight on V8 with zero WASM overhead.",
	},
	{
		need: "A pausable JS VM in Node or Bun",
		tool: link(h, "Psychoscript", PSYCHOSCRIPT, "underline hover:text-amber"),
		why: "Pure JS with AbortSignal. It hands you snapshot bytes; you wire storage and scheduling.",
	},
	{
		need: "Agent-written scripts on Cloudflare",
		tool: "amber",
		why: "SQLite storage, alarms, crash recovery, write gates, inspect(), and fork() come wired in.",
		highlight: true,
	},
];

const compareSection = (h: H) => {
	const entries = compareEntries(h);

	return h.section.class("mx-auto max-w-6xl border-t border-line px-4 py-14 sm:px-5 sm:py-20").children(
		sectionTitle(h, "compare", "When to use it", "Pick the right tool", "Early software (v0.2). Here is where amber fits—and where it doesn't."),
		h.ul.class("grid gap-3 sm:hidden").children(
			entries.map((entry) =>
				h.li.class("rounded-xl border border-line p-4", entry.highlight ? "border-amber-line bg-amber-soft" : "bg-bg").children(
					h.p.class("text-[12px] font-medium text-faint uppercase").children(entry.need),
					h.p.class("mt-1 text-[15px] font-semibold text-ink").children(entry.tool),
					h.p.class("mt-1.5 text-[14px] text-dim").children(entry.why),
				),
			),
		),
		h.div.class(CARD, "hidden overflow-x-auto sm:block").children(
			h.table.class("w-full text-left").children(
				h.thead.class("bg-panel text-[12px] font-medium text-faint uppercase").children(
					h.tr.children(h.th.class("px-4 py-2.5").children("If you need"), h.th.class("px-4 py-2.5").children("Use"), h.th.class("px-4 py-2.5").children("Why")),
				),
				h.tbody.children(
					entries.map((entry) =>
						h.tr.class("border-t border-line", entry.highlight && "bg-amber-soft").children(
							h.td.class("px-4 py-3.5 align-top text-[14px] font-medium text-ink").children(entry.need),
							h.td.class("px-4 py-3.5 align-top text-[14px] font-medium text-ink whitespace-nowrap").children(entry.tool),
							h.td.class("px-4 py-3.5 align-top text-[14px] text-dim").children(entry.why),
						),
					),
				),
			),
		),
		h.p.class("mt-5 max-w-4xl text-[13.5px] leading-relaxed text-dim").children(
			h.span.class("font-medium text-ink").children("Good to know: "),
			"Upgrading amber's 1.5 MB WASM build breaks in-flight snapshots (let paused scripts finish first). Scripts run one tool at a time in a sealed QuickJS box—no ",
			inline(h, "fetch"),
			", files, or timers—and you should only load snapshots from your own storage. ",
			link(h, "Full README & HTTP API", REPO, "underline hover:text-ink"),
			".",
		),
	);
};

const footer = (h: H) =>
	h.footer.class("border-t border-line").children(
		h.div.class("mx-auto flex max-w-6xl flex-wrap items-center gap-x-6 gap-y-2 px-4 py-8 text-[13px] text-faint sm:px-5").children(
			h.span.children("Built on ", link(h, "dquickts", "https://github.com/stencil-hq/dquickts", "underline hover:text-ink"), " (QuickJS in WASM)."),
			h.span.class("ml-auto flex items-center gap-4").children(
				link(h, "Brand", "/brand/", "underline hover:text-ink"),
				link(h, "GitHub", REPO, "underline hover:text-ink"),
				h.span.children("Effect v4 · @effect/ui · Cloudflare Durable Objects · MIT"),
			),
		),
	);

export const pageTitle = (model: Model): string =>
	Option.exists(Option.flatMap(model.snapshot, (snapshot) => snapshot.outcome), isWaiting) ? "amber · waiting for you" : "amber: pause code your agent wrote";

export const pageView = <R1, R2>(h: H, model: Model, agent: View.Content<Message, R1>, dungeon: View.Content<Message, R2>) =>
	h.div.class("min-h-full").children(
		header(h),
		h.main.children(hero(h, agent), useSection(h), playSection(h, model, dungeon), compareSection(h)),
		footer(h),
	);
