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
				link(h, "When to use", "#compare", "hidden rounded-md px-2.5 py-1.5 text-dim hover:text-ink md:inline"),
				link(h, "Use it", "#use", "hidden rounded-md px-2.5 py-1.5 text-dim hover:text-ink lg:inline"),
				link(h, "Limits", "#limits", "hidden rounded-md px-2.5 py-1.5 text-dim hover:text-ink lg:inline"),
				link(h, "Swarm", "/swarm", "rounded-md px-2 py-1.5 text-dim hover:text-ink sm:px-2.5"),
				link(h, "Benchmarks", "/benchmarks", "rounded-md px-2 py-1.5 text-dim hover:text-ink sm:px-2.5"),
				link(h, "GitHub", REPO, `${SECONDARY} ml-1 h-8 px-2.5 text-[12.5px] sm:ml-2 sm:px-3 sm:text-[13px]`),
			),
		),
	);

const hero = <R>(h: H, dungeon: View.Content<Message, R>) =>
	h.section.class("mx-auto grid max-w-6xl grid-cols-1 items-start gap-8 px-4 pt-8 pb-12 sm:px-5 lg:grid-cols-[minmax(0,0.88fr)_minmax(0,1.12fr)] lg:items-center lg:gap-10 lg:pt-16 lg:pb-16 [&>*]:min-w-0").children(
		h.div.children(
			eyebrow(h, "Open source · Cloudflare Durable Objects"),
			h.h1.class("mt-3 text-[36px] leading-[1.06] font-semibold tracking-[-0.03em] sm:text-[52px]").children("Pause code your agent wrote."),
			h.p.class("mt-4 max-w-xl text-[16px] leading-relaxed text-dim sm:text-[17px]").children(
				"Sometimes an AI agent writes a script that has to wait for a person, an approval, or a slow job. amber freezes that script in place, saves it to storage, and lets the server shut down. Send an answer an hour later and it picks up on the exact same line. Nothing runs twice.",
			),
			h.div.class("mt-6 flex flex-wrap gap-2.5 sm:gap-3").children(
				link(h, "Try the code REPL", "#playground", `${PRIMARY} h-10 px-4`),
				link(h, "When to use it", "#compare", `${SECONDARY} h-10 px-4`),
				link(h, "Swarm", "/swarm", `${SECONDARY} h-10 px-4`),
				link(h, "Benchmarks", "/benchmarks", `${SECONDARY} h-10 px-4`),
			),
		),
		h.div.class("min-w-0").children(dungeon),
	);

type CompareEntry = { readonly need: string; readonly tool: Node; readonly why: string; readonly highlight?: boolean };

const compareEntries = (h: H): ReadonlyArray<CompareEntry> => [
	{
		need: "You wrote the code yourself",
		tool: "Workflows, Agents SDK, or a plain DO",
		why: "You don't need amber. Hand-written code runs straight on V8 and wakes up faster.",
	},
	{
		need: "A pausable JS box in Node or Bun",
		tool: link(h, "Psychoscript", PSYCHOSCRIPT, "underline hover:text-amber"),
		why: "Pure JavaScript, no WASM, real async/await, and built-in cancel. It hands you saved bytes; you decide how to store and schedule them.",
	},
	{
		need: "Agent-written scripts hosted on Cloudflare",
		tool: "amber",
		why: "Saving, waking up, crash recovery, write approvals, and retries come wired in. Hand it a script and your tools, and let it wait.",
		highlight: true,
	},
];

const compare = (h: H) => {
	const entries = compareEntries(h);

	return h.section.class("mx-auto max-w-6xl px-4 py-12 sm:px-5 sm:py-16").children(
		sectionTitle(h, "compare", "When to use it", "Pick the right tool for the job", "amber is not trying to replace everything. Here is when to use something else."),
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
			"One honest difference: ",
			link(h, "Psychoscript", PSYCHOSCRIPT, "underline hover:text-ink"),
			" is a pure-JS engine with ",
			inline(h, "async/await"),
			". amber runs QuickJS in WebAssembly right now, so scripts call ",
			inline(h, "tool()"),
			" without ",
			inline(h, "await"),
			". Psychoscript is the engine; amber is the hosted wrapper around one.",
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
			"In your app",
			"Add it to a Durable Object",
			"Give amber your storage, your tools, and an optional approval check. Every call returns Waiting, Running, Finished, or Failed.",
		),
		code(h, INSTALL_SNIPPET),
		h.div.class("mt-4").children(code(h, USE_SNIPPET)),
		h.div.class("mt-4 grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4 [&>*]:min-w-0").children(
			toolKind(h, "read(schema, fn)", "Look-only tools. Runs right away. If the server crashes later, it may run again."),
			toolKind(h, "write(schema, fn)", "Tools that change things. Saves first and passes a unique key so you can avoid doing the same change twice."),
			toolKind(h, "external(schema, { timeoutMs })", "Pause and wait for someone. Stops the script until you send an answer, or time runs out."),
			toolKind(h, "gate · inspect · fork", "Hold or block a change before it runs, see which line a paused script stopped on, or branch a paused run to try different answers."),
		),
		h.p.class("mt-4 text-[13.5px] text-dim").children(
			"Bad tool arguments come back as normal ",
			inline(h, "try/catch"),
			" errors. Ending a script with a bare ",
			inline(h, "{ a, b: 1 }"),
			" returns it as an object, not a syntax error. ",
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
			"Real example",
			"Using amber inside a coding agent",
			"We gave our coding agent (Pi) an amber tool. Instead of stopping to chat before every command, the agent writes one script that pauses before each change and picks right back up after you say yes.",
		),
		h.div.class("grid grid-cols-1 gap-5 lg:grid-cols-2 [&>*]:min-w-0").children(
			h.div.children(
				h.h3.class("mb-2 text-[14px] font-semibold").children("One script, paused before deploy"),
				code(h, PI_SNIPPET),
				h.p.class("mt-2.5 text-[13px] text-dim").children(
					"Every ",
					inline(h, 'tool("change")'),
					" pauses first. You see the exact command before it runs and approve, refuse, or leave it saved on disk for later.",
				),
			),
			h.div.children(
				h.h3.class("mb-2 text-[14px] font-semibold").children("Mock release: 5 runs each way (Claude Opus 5.5)"),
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
					"Without amber, every approval ends the agent's turn and makes it re-read the whole chat. With amber, the script waits on disk while the model stays off. Neither side picked the wrong account here, so this proves lower cost and exact-command approvals, not a caught bug yet. ",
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
			"How it works",
			"Saves the running program, not a replay log",
			"Most pause systems re-run your script from line 1 every time it wakes up. amber actually freezes it in memory and saves the pause.",
		),
		h.div.class("grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4 [&>*]:min-w-0").children(
			howCard(h, "01", "Freeze at tool()", ["When a script calls a waiting tool, the engine pauses it mid-line and packs up its variables, loops, and call stack."]),
			howCard(h, "02", "Save only what changed", ["We don't save the whole JavaScript engine—only the values your script created. Usually a few KB."]),
			howCard(h, "03", "Wake up anywhere", ["When the answer arrives, a fresh server loads those few KB and hands the answer straight back to ", inline(h, "tool()"), "."]),
			howCard(h, "04", "Long loops pause themselves", ["If a script loops too long, amber pauses it automatically and schedules an alarm to keep going."]),
		),
		h.div.class("mt-8 grid grid-cols-1 gap-4 lg:grid-cols-2 [&>*]:min-w-0").children(
			h.div.children(h.h3.class("mb-2 text-[14px] font-semibold").children("The host side of one pause"), code(h, HOST_SNIPPET)),
			h.div.class(CARD, "p-5").children(
				h.h3.class("text-[14px] font-semibold").children("Why not just replay from the top?"),
				h.p.class("mt-2 text-[14px] text-dim").children(
					"Replay only works if a script does the exact same thing every time. AI-written scripts use ",
					inline(h, "Math.random()"),
					" and ",
					inline(h, "Date.now()"),
					" all the time. If you replay them, they can take a different branch than the one you approved. amber never re-runs code between tool calls.",
				),
			),
		),
	);

const proofItem = (h: H, title: string, body: string) =>
	h.li.class("border-t border-line py-3 first:border-t-0").children(h.p.class("font-medium").children(title), h.p.class("mt-0.5 text-[14px] text-dim").children(body));

const proof = (h: H) =>
	h.section.class("mx-auto max-w-6xl px-4 py-12 sm:px-5 sm:py-16").children(
		sectionTitle(h, "proof", "Tested by breaking it", "What happens when we kill it mid-run", "Our test suite runs the real Cloudflare runtime and crashes it on purpose while scripts are halfway done."),
		h.ul.class(CARD, "px-5 py-2").children(
			proofItem(h, "Killed mid-approval", "We hard-kill the server process (SIGKILL) and abort the object between answers. The script still finishes with the exact right choices."),
			proofItem(h, "Killed mid-loop", "A 3-million-step loop runs in small chunks. We kill the server after chunk 6; it wakes up on its own and gets the exact same sum as V8."),
			proofItem(h, "7,346 random crashes, 0 wrong answers", "We ran 560 scripts and crashed them at random moments—mid-save, mid-tool, mid-resume. Every single one ended with the same result and side effects as a clean run."),
			proofItem(h, "Bad calls fail loudly", "Answering twice, using an old token, or answering a finished script always returns a clear error instead of corrupting state."),
		),
	);

const api = (h: H) =>
	h.section.class("mx-auto max-w-6xl px-4 py-12 sm:px-5 sm:py-16").children(
		sectionTitle(h, "api", "Demo API", "Drive this demo with curl", "The live site also speaks plain HTTP, so you can start, answer, and kill a script from your terminal."),
		code(h, CURL_SNIPPET),
		h.div.class("mt-4 grid grid-cols-1 gap-3 text-[14px] sm:grid-cols-2 [&>*]:min-w-0").children(
			h.p.class("text-dim").children(inline(h, "POST /api/p/:id/start"), " sends a script to run (up to 8,000 characters)."),
			h.p.class("text-dim").children(inline(h, "POST /api/p/:id/answer"), " sends JSON back as the return value of ", inline(h, "tool()"), "."),
			h.p.class("text-dim").children(inline(h, "POST /api/p/:id/kill"), " aborts the running server; storage stays intact."),
			h.p.class("text-dim").children(inline(h, "GET /api/p/:id"), " shows the current state, steps, kills, and saved size."),
		),
	);

const limit = (h: H, title: string, body: ReadonlyArray<Node>) =>
	h.li.class("text-[14px] text-dim").children(h.span.class("font-medium text-ink").children(`${title}. `), body);

const limits = (h: H) =>
	h.section.class("mx-auto max-w-6xl px-4 py-12 sm:px-5 sm:py-16").children(
		sectionTitle(h, "limits", "Limits", "What it is not", "Early software (v0.2). Read these before you build on it."),
		h.ul.class("grid list-disc grid-cols-1 gap-x-8 gap-y-3 pl-5 sm:grid-cols-2").children(
			limit(h, "No await, and no tool() inside .map() or .forEach()", [
				"Call ",
				inline(h, "tool()"),
				" directly—it pauses on its own. Use a normal ",
				inline(h, "for...of"),
				" loop instead of callbacks. Want real ",
				inline(h, "async/await"),
				"? Look at ",
				link(h, "Psychoscript", PSYCHOSCRIPT, "underline hover:text-ink"),
				".",
			]),
			limit(h, "Upgrading amber breaks paused scripts", [
				"Saved pauses only load into the exact same engine build (1.5 MB WASM, 510 KB gzipped). Let running scripts finish before you upgrade.",
			]),
			limit(h, "Slower than V8 on heavy math", ["QuickJS is an interpreter. Great for glue code and approvals, bad for crunching big data."]),
			limit(h, "Overkill for code you write yourself", ["If you are writing a normal workflow ahead of time, Cloudflare Workflows or a plain Durable Object is simpler and faster."]),
			limit(h, "No fetch, files, or timers inside scripts", ["Scripts live in a sealed box. The only way to touch the outside world is through the ", inline(h, "tool()"), " functions you give them."]),
			limit(h, "One running script per Durable Object", ["Each Durable Object holds one paused script at a time (unless you give each one its own storage prefix)."]),
			limit(h, "Don't accept snapshots from users", ["Only load saved pauses from your own storage, never from an HTTP request."]),
			limit(h, "Demo limits on this site", ["Scripts up to 8,000 characters, answers up to 16,000 characters, max 2,000 chunks per run."]),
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
	Option.exists(Option.flatMap(model.snapshot, (snapshot) => snapshot.outcome), isWaiting) ? "amber · waiting for you" : "amber: pause code your agent wrote";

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
					"Code REPL",
					"Edit a script, freeze it, kill the server",
					"Three short examples running live on Cloudflare: human approvals, keeping variables alive across crashes, and a long loop that pauses itself.",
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
