import { Story } from "@effect/ui/testing";
import { Effect, Option } from "effect";
import { describe, expect, test } from "vitest";
import { Finished, ProgramId, type Snapshot, Waiting } from "../../../shared/protocol";
import { AgentAnswer, AgentBusy, AgentFetch, AgentKill, AgentMessage, AgentStart, AgentWorkbench } from "./app";

const makeSnapshot = (id: ProgramId, outcome: Snapshot["outcome"], overrides: Partial<Snapshot> = {}): Snapshot => ({
	id,
	outcome,
	steps: [],
	totalSteps: 1,
	kills: [],
	objects: 1,
	current: "aaaa1111",
	deltaBytes: 1840,
	baseSha: "abc123",
	...overrides,
});

const runStory = (body: (s: Story.Steps<typeof AgentWorkbench>) => void): void =>
	Effect.gen(function* () {
		const s = yield* Story.make(AgentWorkbench, {});

		body(s);
	}).pipe(Effect.scoped, Effect.runSync);

describe("AgentWorkbench", () => {
	test("pauses on staging, advances to prod, survives kill, and finishes", () => {
		runStory((s) => {
			const id = s.model.id;
			const staging = makeSnapshot(id, Option.some(Waiting.make({ call: { name: "approve", args: '{"target":"staging"}' } })), { totalSteps: 1 });

			const prod = makeSnapshot(id, Option.some(Waiting.make({ call: { name: "approve", args: '{"target":"prod"}' } })), {
				totalSteps: 2,
				objects: 2,
				current: "bbbb2222",
				kills: [{ at: 1, afterStep: 2, object: "aaaa1111" }],
			});

			const done = makeSnapshot(id, Option.some(Finished.make({ result: '{"shipped":1}' })), { totalSteps: 3, objects: 2, current: "bbbb2222" });

			s.expectExact(AgentStart);
			s.resolve(AgentStart, AgentMessage.GotSnapshot({ snapshot: staging }));
			expect(AgentBusy.is("Idle")(s.model.busy)).toBe(true);

			s.send(AgentMessage.ClickedYes()).expectExact(AgentAnswer).resolve(AgentAnswer, AgentMessage.GotSnapshot({ snapshot: prod }));
			expect(Option.map(s.model.snapshot, (snap) => snap.totalSteps)).toEqual(Option.some(2));

			s.send(AgentMessage.ClickedKill())
				.expectExact(AgentKill)
				.resolve(AgentKill, AgentMessage.CompletedKill())
				.expectExact(AgentFetch)
				.resolve(AgentFetch, AgentMessage.GotSnapshot({ snapshot: prod }));
			expect(s.model.justKilled).toBe(true);

			s.send(AgentMessage.ClickedNo()).expectExact(AgentAnswer).resolve(AgentAnswer, AgentMessage.GotSnapshot({ snapshot: done }));
			expect(s.model.justKilled).toBe(false);
			expect(Option.map(s.model.snapshot, (snap) => snap.outcome)).toEqual(Option.some(done.outcome));
		});
	});
});
