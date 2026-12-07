import { Command, Head, UiSchema } from "@effect/ui";
import { Html } from "@effect/ui/html";
import { Effect, Layer, Option, Schema } from "effect";
import { HttpClient, HttpClientResponse } from "effect/http";
import { CodemodeResult, CodemodeRun } from "../../../shared/codemode";
import { BENCH_PATH, BENCH_SYSTEMS, BenchBoard, BenchResult, BenchRun, BenchSystem } from "../../../shared/bench";
import { benchView } from "./view";

export const BenchPhase = UiSchema.TaggedEnum({
	Idle: {},
	RunningCodemode: { queue: Schema.Array(BenchSystem) },
	RunningSystem: { system: BenchSystem, queue: Schema.Array(BenchSystem) },
});

export type BenchPhase = typeof BenchPhase.Type;

export const isBenchBusy = (phase: BenchPhase): boolean => !BenchPhase.is("Idle")(phase);

export const BenchModel = Schema.Struct({
	results: Schema.Array(BenchResult),
	codemode: Schema.Option(CodemodeResult),
	phase: BenchPhase,
	log: Schema.Array(Schema.String),
	error: Schema.Option(Schema.String),
});

export type BenchModel = typeof BenchModel.Type;

export const BenchMessage = UiSchema.TaggedEnum({
	GotBoard: { board: BenchBoard },
	GotCodemode: { result: CodemodeResult },
	GotCodemodeRun: { run: CodemodeRun },
	FailedCodemode: { reason: Schema.String },
	NoCodemodeYet: {},
	ClickedRunAll: {},
	GotRun: { run: BenchRun },
	FailedRun: { system: BenchSystem, reason: Schema.String },
	FailedBoard: { reason: Schema.String },
});

export type BenchMessage = typeof BenchMessage.Type;

const reasonOf = (error: { readonly message: string }) => error.message;

export class LoadBoard extends Command.Service<LoadBoard>()("amber/LoadBoard", {
	args: {},
	success: BenchMessage,
}) {
	static readonly layer = this.toLayer(
		Effect.gen(function* () {
			const client = yield* HttpClient.HttpClient;

			return () =>
				client.get(BENCH_PATH).pipe(
					Effect.flatMap(HttpClientResponse.filterStatusOk),
					Effect.flatMap(HttpClientResponse.schemaBodyJson(BenchBoard)),
					Effect.map((board) => BenchMessage.GotBoard({ board })),
					Effect.catch((error) => Effect.succeed(BenchMessage.FailedBoard({ reason: reasonOf(error) }))),
				);
		}),
	);
}

export class LoadCodemode extends Command.Service<LoadCodemode>()("amber/LoadCodemode", {
	args: {},
	success: BenchMessage,
}) {
	static readonly layer = this.toLayer(
		Effect.gen(function* () {
			const client = yield* HttpClient.HttpClient;

			return () =>
				client.get(`${BENCH_PATH}/codemode`).pipe(
					Effect.flatMap(HttpClientResponse.filterStatusOk),
					Effect.flatMap(HttpClientResponse.schemaBodyJson(CodemodeResult)),
					Effect.map((result) => BenchMessage.GotCodemode({ result })),
					Effect.catch(() => Effect.succeed(BenchMessage.NoCodemodeYet())),
				);
		}),
	);
}

export class RunCodemode extends Command.Service<RunCodemode>()("amber/RunCodemode", {
	args: {},
	success: BenchMessage,
}) {
	static readonly layer = this.toLayer(
		Effect.gen(function* () {
			const client = yield* HttpClient.HttpClient;

			return () =>
				client.post(`${BENCH_PATH}/codemode`).pipe(
					Effect.flatMap(HttpClientResponse.filterStatusOk),
					Effect.flatMap(HttpClientResponse.schemaBodyJson(CodemodeRun)),
					Effect.map((run) => BenchMessage.GotCodemodeRun({ run })),
					Effect.catch((error) => Effect.succeed(BenchMessage.FailedCodemode({ reason: reasonOf(error) }))),
				);
		}),
	);
}

export class RunSystem extends Command.Service<RunSystem>()("amber/RunSystem", {
	args: { system: BenchSystem },
	success: BenchMessage,
}) {
	static readonly layer = this.toLayer(
		Effect.gen(function* () {
			const client = yield* HttpClient.HttpClient;

			return ({ system }) =>
				client.post(`${BENCH_PATH}/${system}`).pipe(
					Effect.flatMap(HttpClientResponse.filterStatusOk),
					Effect.flatMap(HttpClientResponse.schemaBodyJson(BenchRun)),
					Effect.map((run) => BenchMessage.GotRun({ run })),
					Effect.catch((error) => Effect.succeed(BenchMessage.FailedRun({ system, reason: reasonOf(error) }))),
				);
		}),
	);
}

export const BenchCommandsLive = Layer.mergeAll(LoadBoard.layer, LoadCodemode.layer, RunCodemode.layer, RunSystem.layer);

export const initialBenchModel: BenchModel = { results: [], codemode: Option.none(), phase: BenchPhase.Idle(), log: [], error: Option.none() };

const replaceResult = (results: ReadonlyArray<BenchResult>, result: BenchResult): ReadonlyArray<BenchResult> =>
	BENCH_SYSTEMS.flatMap((system) => (system === result.system ? [result] : results.filter((current) => current.system === system)));

const queueOf = (phase: BenchPhase): ReadonlyArray<BenchSystem> =>
	BenchPhase.match(phase, { Idle: () => [], RunningCodemode: ({ queue }) => queue, RunningSystem: ({ queue }) => queue });

const BenchPageDef = Html.component({
	name: "BenchPage",
	model: BenchModel,
	message: BenchMessage,
});

const advance = BenchPageDef.update(($) => {
	const [head, ...rest] = queueOf($.model.phase);

	if (head === undefined) return $.evolve({ phase: BenchPhase.Idle(), log: (log) => [...log, "All systems done."] });

	return $.evolve({ phase: BenchPhase.RunningSystem({ system: head, queue: rest }), log: (log) => [...log, `Running ${head}…`] }).run(RunSystem.make({ system: head }));
});

export const BenchPage = BenchPageDef.make({
	init: ($) => $.set(initialBenchModel).run(LoadBoard.make({}), LoadCodemode.make({})),
	update: {
		GotBoard: ($, { board }) => $.evolve({ results: board.latest }),
		FailedBoard: ($, { reason }) => $.evolve({ error: Option.some(`Could not load results: ${reason}`) }),
		GotCodemode: ($, { result }) => $.evolve({ codemode: Option.some(result) }),
		NoCodemodeYet: ($) => $.model,
		GotCodemodeRun: ($, { run }) =>
			$.combine(
				(step) =>
					step.evolve({
						codemode: Option.some(run.result),
						log: (log) => [
							...log,
							`codemode-pause: ${run.cached ? "cached (ran under 20 s ago)" : "done"}, ${run.result.rows.filter((row) => row.completed && row.consistent).length} of ${run.result.rows.length} runs finished correctly and consistently`,
						],
					}),
				advance,
			),
		FailedCodemode: ($, { reason }) => $.combine((step) => step.evolve({ log: (log) => [...log, `codemode-pause: failed (${reason})`] }), advance),
		ClickedRunAll: ($) =>
			isBenchBusy($.model.phase)
				? $.model
				: $.evolve({ phase: BenchPhase.RunningCodemode({ queue: BENCH_SYSTEMS }), log: ["Running codemode-pause…"], error: Option.none() }).run(RunCodemode.make({})),
		GotRun: ($, { run }) =>
			$.combine(
				(step) =>
					step.evolve({
						results: (results) => replaceResult(results, run.result),
						log: (log) => [
							...log,
							`${run.result.system}: ${run.cached ? "cached (ran under 20 s ago)" : "done"}, approvals ${run.result.approvals.totalMs} ms, loop ${run.result.loop.wallMs} ms`,
						],
					}),
				advance,
			),
		FailedRun: ($, { system, reason }) => $.combine((step) => step.evolve({ log: (log) => [...log, `${system}: failed (${reason})`] }), advance),
	},
	head: () => [Head.title("amber · benchmarks")],
	view: benchView,
});
