import type { View } from "@effect/ui";
import { Option } from "effect";
import { isWaiting } from "../../../shared/protocol";
import type { Message } from "../message";
import type { Model } from "../model";
import { playground } from "./playground";
import { CARD, code, eyebrow, type H, inline, link, type Node, PRIMARY, REPO, SECONDARY, sectionTitle } from "./ui";

const PSYCHOSCRIPT = "https://psychoscript.com";

const HOST_SNIPPET = `const outcome = await script.run(source);

if (outcome._tag === "Waiting") {
  const answer = await askAHuman(outcome.name, outcome.args);
  await script.answer(outcome.token, answer);
}`;

const CURL_SNIPPET = `curl -X POST --data-binary @site/programs/approvals.ts $HOST/api/p/demo/start
curl -X POST -d '[{"id":1,"title":"x","labels":[]}]'  $HOST/api/p/demo/answer
curl -X POST $HOST/api/p/demo/kill
curl -X POST -d 'true'                     $HOST/api/p/demo/answer
curl $HOST/api/p/demo`;

const PI_SNIPPET = `const tests = tool("sh", { command: "node test.js" });

const ship = tool("change", {
  command: "CLOUDFLARE_ACCOUNT_ID=29db7c74 bash deploy.sh",
  why: "deploy to the right account",
});

const live = tool("sh", {
  command: "cat $LIVE_ROOT/29db7c74/app.txt",
});

{ tests: tests.code, deployed: ship.code, live: live.stdout }`;

const PI_ROWS: ReadonlyArray<readonly [string, string, string]> = [
	["Shipped", "5 of 5", "5 of 5"],
	["Wrong-account deploys", "0", "0"],
	["Agent turns", "2.8", "1"],
	["Tokens per release", "88,868", "37,246"],
	["Cost per release", "$0.065", "$0.051"],
	["Times asked", "1.8 (plan)", "3 (exact command)"],
];

const header = (h: H) =>
	h.header.class("sticky top-0 z-10 border-b border-line bg-bg/85 backdrop-blur").children(
		h.div.class("mx-auto flex h-14 max-w-6xl items-center gap-2 px-4 sm:gap-3 sm:px-5").children(
			h.a.attr("href", "/").class("flex items-center gap-2").children(
				h.img.attrs({ src: "/favicon.svg", alt: "", width: "24", height: "24" }),
				h.span.class("text-[15px] font-semibold tracking-[-0.01em]").children("amber"),
			),
			h.nav.attr("aria-label", "Sections").class("ml-auto flex items-center gap-0.5 text-[13px] sm:gap-1 sm:text-[13.5px]").children(
				link(h, "REPL", "#playground", "hidden rounded-md px-2.5 py-1.5 text-dim hover:text-ink sm:inline"),
				link(h, "Where it fits", "#compare", "hidden rounded-md px-2.5 py-1.5 text-dim hover:text-ink md:inline"),
				link(h, "Use it", "#use", "hidden rounded-md px-2.5 py-1.5 text-dim hover:text-ink lg:inline"),
				link(h, "In Pi", "#pi", "hidden rounded-md px-2.5 py-1.5 text-dim hover:text-ink lg:inline"),
				link(h, "Swarm", "/swarm", "rounded-md px-2 py-1.5 text-dim hover:text-ink sm:px-2.5"),
				link(h, "Benchmarks", "/benchmarks", "rounded-md px-2 py-1.5 text-dim hover:text-ink sm:px-2.5"),
				link(h, "GitHub", REPO, `${SECONDARY} ml-1 h-8 px-2.5 text-[12.5px] sm:ml-2 sm:px-3 sm:text-[13px]`),
			),
		),
	);

const hero = <R>(h: H, dungeon: View.Content<Message, R>) =>
	h.section.class("mx-auto grid max-w-6xl grid-cols-1 items-start gap-8 px-4 pt-8 pb-12 sm:px-5 lg:grid-cols-[minmax(0,0.88fr)_minmax(0,1.12fr)] lg:items-center lg:gap-10 lg:pt-16 lg:pb-16 [&>*]:min-w-0").children(
		h.div.children(
			eyebrow(h, "Durable Object harness · codemode-pause · open source"),
			h.h1.class("mt-3 text-[36px] leading-[1.06] font-semibold tracking-[-0.03em] sm:text-[52px]").children("Pause code your agent wrote."),
			h.p.class("mt-4 max-w-xl text-[16px] leading-relaxed text-dim sm:text-[17px]").children(
				"A Cloudflare Durable Object harness for scripts an agent writes at runtime. Call ",
				inline(h, "tool()"),
				" to freeze the call stack into SQLite and let the server die. Atomic storage, alarm loop slicing, write gates, and crash recovery come wired in.",
			),
			h.div.class("mt-6 flex flex-wrap gap-2.5 sm:gap-3").children(
				link(h, "Open the REPL", "#playground", `${PRIMARY} h-10 px-4`),
				link(h, "Where it fits", "#compare", `${SECONDARY} h-10 px-4`),
				link(h, "Swarm", "/swarm", `${SECONDARY} h-10 px-4`),
				link(h, "Benchmarks", "/benchmarks", `${SECONDARY} h-10 px-4`),
			),
		),
		h.div.class("min-w-0").children(dungeon),
	);

type CompareEntry = { readonly need: string; readonly tool: Node; readonly why: string; readonly highlight?: boolean };

const compareEntries = (h: H): ReadonlyArray<CompareEntry> => [
	{
		need: "A workflow you write and deploy yourself",
		tool: "Workflows, Agents SDK, or a DO",
		why: "You wrote the code ahead of time. Plain V8 resumes faster with no interpreter overhead. See /benchmarks.",
	},
	{
		need: "A pure-JS resumable VM in Node or Bun",
		tool: link(h, "Psychoscript", PSYCHOSCRIPT, "underline hover:text-amber"),
		why: "No WASM, real async/await, and built-in AbortSignal. It hands you snapshot bytes; you bring storage, scheduling, and policies.",
	},
	{
		need: "Agent-written scripts on Durable Objects",
		tool: "amber",
		why: "Atomic SQLite commits, alarm loop slicing, crash recovery, read/write/external with idempotency keys, write gates, inspect(), and fork().",
		highlight: true,
	},
];

const compare = (h: H) => {
	const entries = compareEntries(h);

	return h.section.class("mx-auto max-w-6xl px-4 py-12 sm:px-5 sm:py-16").children(
		sectionTitle(h, "compare", "Where it fits", "A durable harness, not just a VM", "Several good tools now live in this space. Pick the layer that matches what you need."),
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
		h.p.class("mt-4 max-w-3xl text-[14px] text-dim").children(
			"amber currently runs on ",
			inline(h, "dquickts"),
			" (QuickJS in 1.5 MB WASM, synchronous ",
			inline(h, "tool()"),
			", no ",
			inline(h, "await"),
			"). ",
			link(h, "Psychoscript", PSYCHOSCRIPT, "underline hover:text-ink"),
			" is a pure-JS VM with ",
			inline(h, "async/await"),
			" and ",
			inline(h, "AbortSignal"),
			", and leaves storage, alarms, and write policies to you. They solve adjacent layers of the same problem: amber's harness could sit on a pure-JS VM too.",
		),
	);
};

const INSTALL_SNIPPET = `npm install github:acoyfellow/amber effect`;

const USE_SNIPPET = `import { DurableObject } from "cloudflare:workers";
import { Schema } from "effect";
import { DurableScript, durableObjectStorage, external, read, write } from "@acoyfellow/amber";
import wasm from "@acoyfellow/amber/dq.wasm";

export class Script extends DurableObject<Env> {
  script = new DurableScript({
    programId: this.ctx.id.toString(),
    storage: durableObjectStorage(this.ctx.storage),
    wasm,
    tools: {
      list_issues: read(Schema.Struct({ repo: Schema.String }), ({ repo }) => github.list(repo)),
      close_issue: write(Schema.Struct({ id: Schema.Number }), ({ id }, { key }) =>
        github.close(id, { idempotencyKey: key }),
      ),
      ask_human: external(Schema.Struct({ question: Schema.String }), { timeoutMs: 7 * 86_400_000 }),
    },
    gate: (plan) =>
      plan.tool === "close_issue" ? { hold: "needs reviewer" } : { allow: true },
  });

  run(source: string) { return this.script.run(source); }
  answer(token: string, value: unknown) { return this.script.answer(token, value); }
  override alarm() { return this.script.alarm(); }
}`;

const toolKind = (h: H, name: string, body: string) =>
	h.div.class(CARD, "p-4").children(h.p.class("font-mono text-[13px] text-amber").children(name), h.p.class("mt-1.5 text-[14px] text-dim").children(body));

const use = (h: H) =>
	h.section.class("mx-auto max-w-6xl px-4 py-12 sm:px-5 sm:py-16").children(
		sectionTitle(
			h,
			"use",
			"The harness",
			"Storage, tools, and write gates in one class",
			"Give DurableScript storage, the engine, your tools, and an optional gate. Every call returns Waiting, Running, Finished, or Failed.",
		),
		code(h, INSTALL_SNIPPET),
		h.div.class("mt-4").children(code(h, USE_SNIPPET)),
		h.div.class("mt-4 grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4 [&>*]:min-w-0").children(
			toolKind(h, "read(schema, fn)", "Runs inline, no snapshot. After a crash the script resumes from its last snapshot, so reads can repeat."),
			toolKind(h, "write(schema, fn)", "Snapshots before it runs and passes an idempotency key. Delivery is at least once: deduplicate on the key."),
			toolKind(h, "external(schema, { timeoutMs })", "Does not run at all. The program pauses until answer(token, value), or Timeout is thrown into it."),
			toolKind(h, "gate · inspect() · fork()", "Hold or deny any write before it runs, read the paused line and history, or fork a waiting snapshot with writes off by default."),
		),
		h.p.class("mt-4 text-[13.5px] text-dim").children(
			"Arguments are validated with each tool's Schema, and bad inputs arrive as catchable errors. A bare ",
			inline(h, "{ a, b: 1 }"),
			" on the last line is returned as an object, not parsed as a block. ",
			link(h, "Read the full README", REPO, "underline hover:text-ink"),
			".",
		),
	);

const piRow = (h: H, metric: string, plain: string, amber: string) =>
	h.tr.class("border-t border-line").children(
		h.td.class("px-3.5 py-2.5 text-[13.5px] text-dim").children(metric),
		h.td.class("px-3.5 py-2.5 text-right font-mono text-[13px] text-dim").children(plain),
		h.td.class("px-3.5 py-2.5 text-right font-mono text-[13px] font-medium text-ink").children(amber),
	);

const piExample = (h: H) =>
	h.section.class("mx-auto max-w-6xl px-4 py-12 sm:px-5 sm:py-16").children(
		sectionTitle(
			h,
			"pi",
			"In a coding agent",
			"Give Pi itself amber",
			"examples/pi is a Pi extension that adds amber_run, amber_status and /amber. Instead of ending a turn on every approval, the agent writes one script that pauses before each change and resumes from the same line, even in a new session.",
		),
		h.div.class("grid grid-cols-1 gap-5 lg:grid-cols-2 [&>*]:min-w-0").children(
			h.div.children(
				h.h3.class("mb-2 text-[14px] font-semibold").children("One script, paused before deploy"),
				code(h, PI_SNIPPET),
				h.p.class("mt-2.5 text-[13px] text-dim").children(
					"Changes go through ",
					inline(h, "gate"),
					" as holds. You see the exact command before it runs and approve, refuse (throwing ",
					inline(h, "Denied"),
					" into the script), or leave it paused on disk.",
				),
			),
			h.div.children(
				h.h3.class("mb-2 text-[14px] font-semibold").children("Release bench: 5 runs each way (Claude Opus 5.5)"),
				h.div.class(CARD, "overflow-x-auto").children(
					h.table.class("w-full text-left").children(
						h.thead.class("bg-panel text-[12px] font-medium text-faint uppercase").children(
							h.tr.children(
								h.th.class("px-3.5 py-2.5").children("Metric"),
								h.th.class("px-3.5 py-2.5 text-right").children("Plain Pi"),
								h.th.class("px-3.5 py-2.5 text-right text-ink").children("Pi + amber"),
							),
						),
						h.tbody.children(PI_ROWS.map(([metric, plain, amber]) => piRow(h, metric, plain, amber))),
					),
				),
				h.p.class("mt-2.5 text-[13px] text-dim").children(
					"Each approval in plain Pi ends a turn and re-reads the conversation; amber waits on disk while the model stays off. Neither arm picked the wrong account here, so safety is still untested. ",
					link(h, "Read examples/pi", `${REPO}/tree/site/examples/pi`, "underline hover:text-ink"),
					" · ",
					link(h, "See the /swarm demo", "/swarm", "underline hover:text-ink"),
					".",
				),
			),
		),
	);

const howCard = (h: H, n: string, title: string, body: ReadonlyArray<Node>) =>
	h.div.class(CARD, "p-5").children(
		h.span.class("font-mono text-[12px] text-amber").children(n),
		h.h3.class("mt-1.5 text-[16px] font-semibold").children(title),
		h.p.class("mt-2 text-[14px] text-dim").children(body),
	);

const how = (h: H) =>
	h.section.class("mx-auto max-w-6xl px-4 py-12 sm:px-5 sm:py-16").children(
		sectionTitle(
			h,
			"how",
			"Under the hood",
			"The engine saves the program, not a log of it",
			"Today the engine slot runs dquickts, a QuickJS fork compiled to WebAssembly that can serialize a whole suspended runtime. Nothing replays between tool calls.",
		),
		h.div.class("grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4 [&>*]:min-w-0").children(
			howCard(h, "01", "tool() freezes it", ["The host function returns ", inline(h, "JS_SuspendCall()"), ". The engine moves every JS frame to the heap and unwinds. The script never sees it."]),
			howCard(h, "02", "Only the delta is stored", [
				"The base runtime is byte-identical in every isolate, so it is rebuilt, hash-checked, and never stored. SQLite holds the delta: about 2.6 KB.",
			]),
			howCard(h, "03", "Any object can resume", ["A new request gets a fresh wasm instance, restores base plus delta, and calls ", inline(h, "JS_ResumeWith(answer)"), ". The call returns the answer."]),
			howCard(h, "04", "Loops are sliced", ["A tick budget suspends long synchronous code mid-loop. Durable Object alarms continue it, one slice at a time, across kills."]),
		),
		h.div.class("mt-8 grid grid-cols-1 gap-4 lg:grid-cols-2 [&>*]:min-w-0").children(
			h.div.children(h.h3.class("mb-2 text-[14px] font-semibold").children("The host side of one pause"), code(h, HOST_SNIPPET)),
			h.div.class(CARD, "p-5").children(
				h.h3.class("text-[14px] font-semibold").children("Why not replay?"),
				h.p.class("mt-2 text-[14px] text-dim").children(
					"Replay harnesses save each tool result and re-run the script from the top after every pause. That needs deterministic code. Agent-written scripts often read ",
					inline(h, "Math.random()"),
					" or ",
					inline(h, "Date.now()"),
					". Strict replay then refuses to resume; lenient replay resumes a different run than the one the human approved. Here nothing between two ",
					inline(h, "tool()"),
					" calls runs again. Write tools still need idempotency keys because a kill can land after a write runs and before its result is saved.",
				),
			),
		),
	);

const proofItem = (h: H, title: string, body: string) =>
	h.li.class("border-t border-line py-3 first:border-t-0").children(h.p.class("font-medium").children(title), h.p.class("mt-0.5 text-[14px] text-dim").children(body));

const proof = (h: H) =>
	h.section.class("mx-auto max-w-6xl px-4 py-12 sm:px-5 sm:py-16").children(
		sectionTitle(h, "proof", "Tested by killing it", "What npm run check proves", "The end-to-end suite runs the real Worker under workerd and kills it while programs are mid-flight."),
		h.ul.class(CARD, "px-5 py-2").children(
			proofItem(h, "A tool-call program survives SIGKILL and ctx.abort()", "The approvals program runs four steps across at least three Durable Object instances. The whole workerd process is SIGKILLed between two steps, and ctx.abort() is called between two others. It finishes with the right decisions."),
			proofItem(h, "A CPU-bound loop survives a kill mid-loop", "Three million iterations in 25 alarm slices. workerd is SIGKILLed after slice 6; after the restart the alarms resume on their own and the sum matches V8."),
			proofItem(h, "A kill fuzz finds no wrong outcomes", "Four scripts (including gated writes) × 70 seeds × 2 storage modes: 560 runs, 7,346 injected crashes, 7,346 recoveries, 0 outcomes or side effects that differ from a clean run. Every repeated write carries the same idempotency key and arguments."),
			proofItem(h, "Errors are loud", "Answering a finished program is refused (NotWaiting). Stale tokens fail (StaleToken). Illegal state moves fail (IllegalTransition)."),
		),
	);

const api = (h: H) =>
	h.section.class("mx-auto max-w-6xl px-4 py-12 sm:px-5 sm:py-16").children(
		sectionTitle(h, "api", "Demo API", "Drive this demo from anywhere", "The playground talks Effect RPC. The same demo object also answers plain HTTP, so curl works too."),
		code(h, CURL_SNIPPET),
		h.div.class("mt-4 grid grid-cols-1 gap-3 text-[14px] sm:grid-cols-2 [&>*]:min-w-0").children(
			h.p.class("text-dim").children(inline(h, "POST /api/p/:id/start"), " body is the program (up to 8000 characters). Starts over if the id is taken."),
			h.p.class("text-dim").children(inline(h, "POST /api/p/:id/answer"), " body is JSON. It becomes the return value of the pending ", inline(h, "tool()"), " call."),
			h.p.class("text-dim").children(inline(h, "POST /api/p/:id/kill"), " records the kill, then ", inline(h, "ctx.abort()"), ". The next request gets a new object."),
			h.p.class("text-dim").children(inline(h, "GET /api/p/:id"), " returns the snapshot: outcome, steps, kills, object count, stored bytes."),
		),
	);

const limit = (h: H, title: string, body: ReadonlyArray<Node>) =>
	h.li.class("text-[14px] text-dim").children(h.span.class("font-medium text-ink").children(`${title}. `), body);

const limits = (h: H) =>
	h.section.class("mx-auto max-w-6xl px-4 py-12 sm:px-5 sm:py-16").children(
		sectionTitle(h, "limits", "Limits", "What it is not", "Experimental, version 0.2. These are the edges."),
		h.ul.class("grid list-disc grid-cols-1 gap-x-8 gap-y-3 pl-5 sm:grid-cols-2").children(
			limit(h, "Synchronous tool(), no await", [
				"Scripts call ",
				inline(h, "tool()"),
				" directly without ",
				inline(h, "await"),
				", and cannot call ",
				inline(h, "tool()"),
				" inside callbacks like ",
				inline(h, ".map()"),
				" or ",
				inline(h, ".forEach()"),
				" (use ",
				inline(h, "for...of"),
				"). For ",
				inline(h, "async/await"),
				" and ",
				inline(h, "AbortSignal"),
				" inside a pure-JS VM, see ",
				link(h, "Psychoscript", PSYCHOSCRIPT, "underline hover:text-ink"),
				".",
			]),
			limit(h, "1.5 MB WASM, same build only", [
				"A snapshot loads only into the ",
				inline(h, "dq.wasm"),
				" that wrote it (510 KB gzipped). A new engine build makes stored programs unreadable; drain or pin in-flight runs.",
			]),
			limit(h, "Interpreter speed", ["QuickJS is much slower than V8. Fine for agent glue code, not for heavy computation."]),
			limit(h, "Code you write yourself", ["If you write the workflow ahead of time, Workflows, the Agents SDK, or a plain Durable Object resume faster. See /benchmarks."]),
			limit(h, "A small world", ["No network, timers, Intl, or Temporal inside the program. ", inline(h, "tool()"), " is the only way out."]),
			limit(h, "One program per object", ["A runtime holds one suspended execution per DurableScript prefix."]),
			limit(h, "Snapshots are trusted", ["They are read only from the object's own storage, never from a request."]),
			limit(h, "Public demo caps", ["8000-character programs, 16000-character answers, a 50-tick budget per slice, and at most 2000 slices per program."]),
		),
	);

const footer = (h: H) =>
	h.footer.class("border-t border-line").children(
		h.div.class("mx-auto flex max-w-6xl flex-wrap items-center gap-x-6 gap-y-2 px-4 py-8 text-[13px] text-faint sm:px-5").children(
			h.span.children("Built on ", link(h, "dquickts", "https://github.com/stencil-hq/dquickts", "underline hover:text-ink"), ", a QuickJS fork by Stencil. QuickJS by Fabrice Bellard and Charlie Gordon."),
			h.span.class("ml-auto").children("Effect v4 · @effect/ui · Cloudflare Durable Objects · MIT"),
		),
	);

export const pageTitle = (model: Model): string =>
	Option.exists(Option.flatMap(model.snapshot, (snapshot) => snapshot.outcome), isWaiting) ? "amber · waiting for you" : "amber: Durable Object harness for code your agent wrote";

export const pageView = <R>(h: H, model: Model, dungeon: View.Content<Message, R>) =>
	h.div.class("min-h-full").children(
		header(h),
		h.main.children(
			hero(h, dungeon),
			compare(h),
			h.section.class("mx-auto max-w-6xl px-4 py-12 sm:px-5 sm:py-16").children(
				sectionTitle(
					h,
					"playground",
					"REPL Playground",
					"Edit a script, freeze it, kill the object",
					"Three short scripts on a real Durable Object: approvals, a closure across kills, and a 3-million-iteration alarm-sliced loop.",
				),
				playground(h, model),
			),
			use(h),
			piExample(h),
			how(h),
			proof(h),
			api(h),
			limits(h),
		),
		footer(h),
	);
