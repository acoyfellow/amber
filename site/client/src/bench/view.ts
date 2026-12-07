import type { Html } from "@effect/ui/html";
import { Option } from "effect";
import { CODEMODE_LABELS, type CodemodeResult, type CodemodeRow, VARIANT_LABELS } from "../../../shared/codemode";
import { APPROVAL_COUNT, BENCH_SYSTEMS, type BenchResult, type BenchSystem, LOOP_LIMIT, SYSTEM_LABELS } from "../../../shared/bench";
import { code, eyebrow, inline, link, PRIMARY, REPO, SECONDARY, sectionTitle } from "../view/ui";
import { BenchMessage, type BenchModel, BenchPhase, isBenchBusy } from "./app";
import { CODEMODE_SCRIPTS, countLines, IMPLEMENTATIONS } from "./sources";

type B = Html.H<BenchMessage>;

type Direction = "low" | "high";

type Column = { readonly label: string; readonly hint: string; readonly value: (result: BenchResult) => number | null; readonly show: (result: BenchResult) => string; readonly best: Option.Option<Direction> };

const ms = (value: number): string => `${value} ms`;

const nullable = (value: number | null, format: (present: number) => string): string => (value === null ? "n/a" : format(value));

const linesOf = (system: BenchSystem): number => countLines(IMPLEMENTATIONS[system].source);

const APPROVAL_COLUMNS: ReadonlyArray<Column> = [
	{ label: "Correct", hint: "decided deep-equals the expected list", value: (r) => (r.approvals.correct ? 1 : 0), show: (r) => (r.approvals.correct ? "yes" : "NO"), best: Option.none() },
	{ label: "Kills survived", hint: "ctx.abort() before every odd answer", value: (r) => (r.approvals.killable ? r.approvals.kills : null), show: (r) => (r.approvals.killable ? String(r.approvals.kills) : "can't kill"), best: Option.some("high") },
	{ label: "Resume p50", hint: "wall ms from the answer call to the next waiting state", value: (r) => r.approvals.p50Ms, show: (r) => ms(r.approvals.p50Ms), best: Option.some("low") },
	{ label: "Resume p95", hint: "95th percentile of the 8 answers", value: (r) => r.approvals.p95Ms, show: (r) => ms(r.approvals.p95Ms), best: Option.some("low") },
	{ label: "Total", hint: "start to finish, including kills", value: (r) => r.approvals.totalMs, show: (r) => ms(r.approvals.totalMs), best: Option.some("low") },
	{ label: "Bytes / pause", hint: "stored per waiting state", value: (r) => r.approvals.bytesPerPause, show: (r) => nullable(r.approvals.bytesPerPause, (b) => `${b} B`), best: Option.some("low") },
	{ label: "Objects", hint: "distinct Durable Object instances that served the run", value: (r) => r.approvals.objects, show: (r) => nullable(r.approvals.objects, String), best: Option.none() },
	{ label: "Lines of code", hint: "non-blank, non-import lines in the implementation file", value: (r) => linesOf(r.system), show: (r) => String(linesOf(r.system)), best: Option.some("low") },
];

const LOOP_COLUMNS: ReadonlyArray<Column> = [
	{ label: "Correct", hint: "sum equals 1,498,500,000", value: (r) => (r.loop.correct ? 1 : 0), show: (r) => (r.loop.correct ? "yes" : "NO"), best: Option.none() },
	{ label: "Wall", hint: "orchestrator wall time", value: (r) => r.loop.wallMs, show: (r) => ms(r.loop.wallMs), best: Option.some("low") },
	{ label: "CPU", hint: "amber only: sum of slice run times; n/a when the Workers clock did not advance", value: (r) => r.loop.cpuMs, show: (r) => nullable(r.loop.cpuMs, ms), best: Option.none() },
	{ label: "Slices", hint: "amber only: alarm slices", value: (r) => r.loop.slices, show: (r) => nullable(r.loop.slices, String), best: Option.none() },
];

const bestValue = (results: ReadonlyArray<BenchResult>, column: Column): Option.Option<number> =>
	Option.flatMap(column.best, (direction) => {
		const values = results.flatMap((result) => {
			const value = column.value(result);

			return value === null ? [] : [value];
		});

		if (values.length < 2) return Option.none();

		return Option.some(direction === "low" ? Math.min(...values) : Math.max(...values));
	});

const cell = (h: B, result: BenchResult, column: Column, best: Option.Option<number>) => {
	const isBest = Option.exists(best, (value) => column.value(result) === value);

	return h.td.class("px-3 py-2.5 text-right font-mono whitespace-nowrap", isBest ? "font-semibold text-ok" : "text-ink").children(column.show(result), isBest ? " ★" : "");
};

const systemCard = (h: B, result: BenchResult, columns: ReadonlyArray<Column>, best: ReadonlyArray<Option.Option<number>>) =>
	h.li.class("rounded-xl border border-line bg-panel p-4").children(
		h.p.class("text-[14px] font-medium text-ink").children(SYSTEM_LABELS[result.system]),
		h.dl.class("mt-3 grid grid-cols-2 gap-x-4 gap-y-1 text-[13px]").children(
			columns.flatMap((column, index) => {
				const isBest = Option.exists(best[index] ?? Option.none(), (value) => column.value(result) === value);

				return [
					h.dt.class("text-faint").children(column.label),
					h.dd.class("text-right font-mono", isBest ? "font-semibold text-ok" : "text-ink").children(column.show(result), isBest ? " ★" : ""),
				];
			}),
		),
	);

const wideTable = (h: B, results: ReadonlyArray<BenchResult>, columns: ReadonlyArray<Column>, caption: string, best: ReadonlyArray<Option.Option<number>>) =>
	h.div.class("max-w-full overflow-x-auto rounded-xl border border-line").children(
		h.table.class("w-full min-w-[640px] border-collapse text-[13.5px]").children(
			h.caption.class("sr-only").children(caption),
			h.thead.class("bg-panel text-[12px] text-faint").children(
				h.tr.children(
					h.th.attr("scope", "col").class("sticky left-0 bg-panel px-3 py-2 text-left font-medium").children("System"),
					columns.map((column) => h.th.attrs({ scope: "col", title: column.hint }).class("px-3 py-2 text-right font-medium whitespace-nowrap").children(column.label)),
				),
			),
			h.tbody.children(
				results.map((result) =>
					h.tr.class("border-t border-line").children(
						h.th.attr("scope", "row").class("sticky left-0 bg-bg px-3 py-2.5 text-left font-medium whitespace-nowrap shadow-[1px_0_0_var(--color-line)]").children(SYSTEM_LABELS[result.system]),
						columns.map((column, index) => cell(h, result, column, best[index] ?? Option.none())),
					),
				),
			),
		),
	);

const table = (h: B, results: ReadonlyArray<BenchResult>, columns: ReadonlyArray<Column>, caption: string) => {
	const best = columns.map((column) => bestValue(results, column));

	return h.div.children(
		h.ul.attr("aria-label", caption).class("grid gap-3 sm:hidden").children(results.map((result) => systemCard(h, result, columns, best))),
		h.div.class("hidden sm:block").children(wideTable(h, results, columns, caption, best)),
	);
};

const ranAt = (results: ReadonlyArray<BenchResult>): string =>
	results.length === 0 ? "No runs yet." : `Last runs: ${results.map((result) => `${result.system} ${new Date(result.ranAt).toISOString().replace("T", " ").slice(0, 19)} UTC`).join(" · ")}`;

const runPanel = (h: B, model: BenchModel) =>
	h.div.class("mt-6 rounded-xl border border-line bg-panel p-4").children(
		h.div.class("flex flex-wrap items-center gap-3").children(
			h.button
				.attr("type", "button")
				.disabled(isBenchBusy(model.phase))
				.class(PRIMARY, "h-10 px-4")
				.on("click", BenchMessage.ClickedRunAll())
				.children(
					BenchPhase.match(model.phase, {
						Idle: () => "Run all in prod",
						RunningCodemode: () => "Running codemode-pause…",
						RunningSystem: ({ system }) => `Running ${SYSTEM_LABELS[system]}…`,
					}),
				),
			h.span.class("text-[12.5px] text-faint").children("Runs codemode-pause, then the four systems, one after another on this Worker. Each result is cached for 20 s."),
		),
		model.log.length > 0 && h.ol.attr("aria-live", "polite").class("mt-3 space-y-0.5 font-mono text-[12.5px] break-words text-dim").children(model.log.map((line) => h.li.children(line))),
		Option.match(model.error, { onNone: () => null, onSome: (error) => h.p.class("mt-3 text-[13px] text-bad").children(error) }),
	);

const notes = (h: B, results: ReadonlyArray<BenchResult>) =>
	h.div.class("mt-4 grid grid-cols-1 gap-3 sm:grid-cols-2 [&>*]:min-w-0").children(
		results.map((result) =>
			h.div.class("rounded-lg border border-line p-3").children(
				h.p.class("text-[13px] font-medium").children(SYSTEM_LABELS[result.system]),
				h.ul.class("mt-1 list-disc space-y-1 pl-4 text-[12.5px] text-dim").children(result.notes.map((note) => h.li.children(note))),
			),
		),
	);

const implementation = (h: B, system: BenchSystem) =>
	h.details.class("rounded-lg border border-line p-3 [&>*]:min-w-0").children(
		h.summary.class("cursor-pointer text-[14px] font-medium").children(`${SYSTEM_LABELS[system]} · ${linesOf(system)} lines · `, h.span.class("font-mono text-[12px] text-faint break-all").children(IMPLEMENTATIONS[system].file)),
		code(h, IMPLEMENTATIONS[system].excerpt, "mt-3"),
	);

const honesty = (h: B) =>
	h.section.class("mx-auto max-w-6xl px-5 py-10").children(
		sectionTitle(h, "honest", "Read this first", "What this measures, and what it doesn't", "One run, one region, whatever colo served your request. Small numbers move a lot between runs."),
		h.div.class("grid grid-cols-1 gap-4 text-[14px] text-dim md:grid-cols-2 [&>*]:min-w-0").children(
			h.ul.class("list-disc space-y-2 pl-5").children(
				h.li.children(h.span.class("font-medium text-ink").children("amber wins on code shape. "), "The approvals workload is a six-line for loop. It needs no state machine and no determinism rules: nothing replays, so ", inline(h, "Math.random()"), " or a clock read between two tool() calls is fine."),
				h.li.children(h.span.class("font-medium text-ink").children("amber loses on raw CPU. "), "QuickJS is an interpreter, so the loop takes far longer than in V8. Its wall time also includes a 120 ms alarm gap between slices."),
				h.li.children(h.span.class("font-medium text-ink").children("amber scripts live in a small world. "), "No npm packages, no fetch, no timers inside the program. tool() is the only way out."),
			),
			h.ul.class("list-disc space-y-2 pl-5").children(
				h.li.children(h.span.class("font-medium text-ink").children("Workflows is managed. "), "Retries, storage and observability come built in. There is no external kill, so it skips the kills, and its stored bytes are not visible."),
				h.li.children(h.span.class("font-medium text-ink").children("Resume latency is wall time seen by the orchestrator, "), "inside the same Worker. It is not end-user latency. Workflows numbers include up to 25 ms of polling."),
				h.li.children(h.span.class("font-medium text-ink").children("Not measured: "), "cost, cold starts of a new deploy, behaviour under load, or many concurrent programs."),
			),
		),
	);

type Verdict = { readonly text: string; readonly tone: string };

const verdict = (row: CodemodeRow): Verdict => {
	if (row.completed && row.consistent) return { text: "finished, consistent", tone: "text-ok" };

	if (row.outcome === "diverged") return { text: `refused to resume (diverged at call ${row.divergedAt ?? "?"})`, tone: "text-bad" };

	if (row.completed) return { text: "finished, but the approvals were for a different run", tone: "text-bad" };

	return { text: row.reason ?? row.outcome, tone: "text-bad" };
};

const codemodeStat = (h: B, label: string, value: string) => [h.dt.class("text-faint").children(label), h.dd.class("text-right font-mono text-ink").children(value)];

const codemodeCard = (h: B, row: CodemodeRow) => {
	const { text, tone } = verdict(row);

	return h.li.class("rounded-xl border border-line bg-panel p-4").children(
		h.p.class("text-[12px] text-faint").children(VARIANT_LABELS[row.variant]),
		h.p.class("mt-0.5 text-[14px] font-medium text-ink").children(CODEMODE_LABELS[row.system]),
		h.p.class("mt-1.5 text-[14px] font-medium", tone).children(text),
		h.dl.class("mt-3 grid grid-cols-2 gap-x-4 gap-y-1 text-[13px]").children(
			codemodeStat(h, "Script runs", String(row.scriptRuns)),
			codemodeStat(h, "Calls replayed", String(row.replayedCalls)),
			codemodeStat(h, "Kills", String(row.kills)),
			codemodeStat(h, "Resume p50", nullable(row.p50Ms, ms)),
			codemodeStat(h, "Bytes / pause", nullable(row.bytesPerPause, (b) => `${b} B`)),
		),
	);
};

const codemodeWide = (h: B, rows: ReadonlyArray<CodemodeRow>) =>
	h.div.class("max-w-full overflow-x-auto rounded-xl border border-line").children(
		h.table.class("w-full min-w-[760px] border-collapse text-[13.5px]").children(
			h.caption.class("sr-only").children("codemode-pause results"),
			h.thead.class("bg-panel text-[12px] text-faint").children(
				h.tr.children(
					["Script", "System", "Result", "Script runs", "Calls replayed", "Kills", "Resume p50", "Bytes / pause"].map((label, index) =>
						h.th.attr("scope", "col").class("px-3 py-2 font-medium whitespace-nowrap", index < 3 ? "text-left" : "text-right", index === 0 && "sticky left-0 bg-panel").children(label),
					),
				),
			),
			h.tbody.children(
				rows.map((row) => {
					const { text, tone } = verdict(row);

					return h.tr.class("border-t border-line").children(
						h.th.attr("scope", "row").class("sticky left-0 bg-bg px-3 py-2.5 text-left font-medium whitespace-nowrap").children(VARIANT_LABELS[row.variant]),
						h.td.class("px-3 py-2.5 whitespace-nowrap").children(CODEMODE_LABELS[row.system]),
						h.td.class("px-3 py-2.5 font-medium", tone).children(text),
						h.td.class("px-3 py-2.5 text-right font-mono").children(String(row.scriptRuns)),
						h.td.class("px-3 py-2.5 text-right font-mono").children(String(row.replayedCalls)),
						h.td.class("px-3 py-2.5 text-right font-mono").children(String(row.kills)),
						h.td.class("px-3 py-2.5 text-right font-mono whitespace-nowrap").children(nullable(row.p50Ms, ms)),
						h.td.class("px-3 py-2.5 text-right font-mono whitespace-nowrap").children(nullable(row.bytesPerPause, (b) => `${b} B`)),
					);
				}),
			),
		),
	);

const codemodeTable = (h: B, rows: ReadonlyArray<CodemodeRow>) =>
	h.div.children(
		h.ul.class("grid gap-3 sm:hidden").children(rows.map((row) => codemodeCard(h, row))),
		h.div.class("hidden sm:block").children(codemodeWide(h, rows)),
	);

const codemodeSection = (h: B, result: Option.Option<CodemodeResult>) =>
	h.section.class("mx-auto max-w-6xl px-5 py-6").children(
		sectionTitle(
			h,
			"codemode",
			"The workload amber exists for",
			"codemode-pause: an LLM writes a script, the script waits for a human",
			"The script below was not written ahead of time; an agent generates it. It pauses at every tool() call. amber freezes the running program and resumes it. The alternative is replay: re-run the script from the top on every answer and feed back saved results. Replay only works if the script does the same thing every time.",
		),
		h.div.class("mb-4 grid grid-cols-1 gap-3 lg:grid-cols-2 [&>*]:min-w-0").children(
			h.div.children(h.p.class("mb-1.5 text-[13px] font-medium").children(VARIANT_LABELS.deterministic), code(h, CODEMODE_SCRIPTS.deterministic)),
			h.div.children(h.p.class("mb-1.5 text-[13px] font-medium").children(`${VARIANT_LABELS.llm}: the same script, as models often write it`), code(h, CODEMODE_SCRIPTS.llm)),
		),
		Option.match(result, {
			onNone: () => h.p.class("rounded-xl border border-line p-4 text-[14px] text-dim").children("No run yet. Press Run all in prod."),
			onSome: (current) =>
				h.div.children(
					codemodeTable(h, current.rows),
					h.p.class("mt-2 text-[12.5px] text-faint").children(`Ran ${new Date(current.ranAt).toISOString().replace("T", " ").slice(0, 19)} UTC.`),
					h.ul.class("mt-4 list-disc space-y-1.5 pl-5 text-[13px] text-dim").children(current.notes.map((note) => h.li.children(note))),
				),
		}),
	);

const header = (h: B) =>
	h.header.class("sticky top-0 z-10 border-b border-line bg-bg/85 backdrop-blur").children(
		h.div.class("mx-auto flex h-14 max-w-6xl items-center gap-3 px-5").children(
			h.a.attr("href", "/").class("flex items-center gap-2.5").children(
				h.img.attrs({ src: "/favicon.svg", alt: "", width: "24", height: "24" }),
				h.span.class("text-[15px] font-semibold tracking-[-0.01em]").children("amber"),
			),
			h.nav.attr("aria-label", "Pages").class("ml-auto flex items-center gap-1 text-[13.5px]").children(
				link(h, "Playground", "/", "rounded-md px-2.5 py-1.5 text-dim hover:text-ink"),
				link(h, "Swarm", "/swarm", "rounded-md px-2.5 py-1.5 text-dim hover:text-ink"),
				link(h, "GitHub", REPO, `${SECONDARY} ml-2 h-8 text-[13px]`),
			),
		),
	);

export const benchView = (h: B, model: BenchModel) =>
	h.div.class("min-h-full").children(
		header(h),
		h.main.children(
			h.section.class("mx-auto max-w-6xl px-5 pt-12 pb-6").children(
				eyebrow(h, "Production benchmarks"),
				h.h1.class("mt-3 text-[34px] leading-[1.1] font-semibold tracking-[-0.03em] sm:text-[44px]").children("Pause code you didn't write."),
				h.p.class("mt-4 max-w-2xl text-[16px] text-dim").children(
					"amber is for codemode-pause: an agent writes a script at runtime, and the script stops mid-loop to wait for a human. First that workload against replay, the only other way to pause generated code. Then, for context, hand-written workloads against Workflows, the Agents SDK and a plain Durable Object, where those tools are the better choice.",
				),
				runPanel(h, model),
				h.p.class("mt-3 text-[12.5px] text-faint break-words").children(ranAt(model.results)),
			),
			codemodeSection(h, model.codemode),
			h.section.class("mx-auto max-w-6xl px-5 py-6").children(
				sectionTitle(
					h,
					"approvals",
					"For context · hand-written code",
					`Approvals you wrote yourself: ${APPROVAL_COUNT} answers, killed before every odd one`,
					"If you write the code, you can write a state machine, and the V8 options resume faster. The program asks for a yes/no per id and waits. The answer for id is id % 3 !== 0. ★ marks the best value in a column.",
				),
				table(h, model.results, APPROVAL_COLUMNS, "Approvals workload results"),
				notes(h, model.results),
			),
			h.section.class("mx-auto max-w-6xl px-5 py-6").children(
				sectionTitle(h, "loop", "For context · CPU", `Loop: sum of i % 1000 for i < ${LOOP_LIMIT.toLocaleString("en-US")}`, "Pure CPU, no waiting. V8 systems run it in one call or step. amber slices it by a tick budget through alarms."),
				table(h, model.results, LOOP_COLUMNS, "Loop workload results"),
			),
			h.section.class("mx-auto max-w-6xl px-5 py-6").children(
				sectionTitle(h, "code", "Implementations", "The code each system needs", "Lines count non-blank, non-import lines of the implementation file, read from the repo at build time."),
				h.div.class("grid grid-cols-1 gap-3").children(BENCH_SYSTEMS.map((system) => implementation(h, system))),
			),
			honesty(h),
		),
	);
