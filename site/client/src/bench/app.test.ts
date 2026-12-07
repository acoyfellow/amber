import { Story } from "@effect/ui/testing";
import { Effect } from "effect";
import { describe, expect, test } from "vitest";
import type { BenchResult, BenchSystem } from "../../../shared/bench";
import { BenchMessage, BenchPage, BenchPhase, initialBenchModel, LoadBoard, LoadCodemode, RunCodemode, RunSystem } from "./app";
import { countLines } from "./sources";

const result = (system: BenchSystem): BenchResult => ({
	system,
	ranAt: 1,
	approvals: { answers: 8, kills: 4, killable: true, correct: true, resumeMs: [1], p50Ms: 1, p95Ms: 1, totalMs: 10, bytesPerPause: 100, objects: 5 },
	loop: { wallMs: 5, cpuMs: null, correct: true, slices: null },
	notes: [],
});

const runStory = (body: (s: Story.Steps<typeof BenchPage>) => void): void =>
	Effect.gen(function* () {
		const s = yield* Story.make(BenchPage, {});

		s.resolve(LoadBoard, BenchMessage.GotBoard({ board: { latest: [], runs: [] } })).resolve(LoadCodemode, BenchMessage.NoCodemodeYet());
		body(s);
	}).pipe(Effect.scoped, Effect.runSync);

describe("running all benchmarks", () => {
	test("Run all runs codemode-pause first, then every system one at a time", () => {
		runStory((s) => {
			s.send(BenchMessage.ClickedRunAll());
			expect(s.model.phase).toEqual(BenchPhase.RunningCodemode({ queue: ["amber", "workflows", "agents", "durability", "durable-object"] }));
			s.resolve(RunCodemode, BenchMessage.FailedCodemode({ reason: "slow" }));
			expect(s.model.phase).toEqual(BenchPhase.RunningSystem({ system: "amber", queue: ["workflows", "agents", "durability", "durable-object"] }));
			s.resolve(RunSystem.make({ system: "amber" }), BenchMessage.GotRun({ run: { result: result("amber"), cached: false } }));
			expect(s.model.phase).toEqual(BenchPhase.RunningSystem({ system: "workflows", queue: ["agents", "durability", "durable-object"] }));
			expect(s.model.results.map((r) => r.system)).toEqual(["amber"]);
			s.resolve(RunSystem.make({ system: "workflows" }), BenchMessage.FailedRun({ system: "workflows", reason: "boom" }));
			s.resolve(RunSystem.make({ system: "agents" }), BenchMessage.GotRun({ run: { result: result("agents"), cached: true } }));
			s.resolve(RunSystem.make({ system: "durability" }), BenchMessage.GotRun({ run: { result: result("durability"), cached: false } }));
			s.resolve(RunSystem.make({ system: "durable-object" }), BenchMessage.GotRun({ run: { result: result("durable-object"), cached: false } }));
			expect(s.model.phase).toEqual(BenchPhase.Idle());
			expect(s.model.results.map((r) => r.system)).toEqual(["amber", "agents", "durability", "durable-object"]);
			expect(s.model.log.some((line) => line.includes("workflows: failed (boom)"))).toBe(true);
		});
	});

	test("A second click while a run is in flight does nothing", () => {
		const running = { ...initialBenchModel, phase: BenchPhase.RunningSystem({ system: "agents", queue: ["durable-object"] }) };

		runStory((s) => {
			s.given(running).send(BenchMessage.ClickedRunAll()).expectNone();
			expect(s.model).toEqual(running);
		});
	});
});

describe("lines of code", () => {
	test("counts non-blank, non-import lines", () => {
		expect(countLines('import { a } from "b";\n\nconst x = 1;\n  \nexport { x };\n')).toBe(2);
	});
});
