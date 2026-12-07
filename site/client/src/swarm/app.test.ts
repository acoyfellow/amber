import { Story } from "@effect/ui/testing";
import { Effect, Option } from "effect";
import { describe, expect, test } from "vitest";
import { Decided, Escalated, Pass, Reject, type SwarmRun } from "../../../shared/swarm";
import { RunSwarm, SwarmMessage, SwarmPage, SwarmPhase } from "./app";

const run: SwarmRun = {
	items: [
		{ note: "only used in demos", label: "low", by: "quick", route: Decided.make({}), verdict: Pass.make({}), events: [] },
		{ note: "cannot be offline", label: "normal", by: "careful", route: Escalated.make({ pauseBytes: 5000 }), verdict: Reject.make({ expected: "urgent" }), events: [] },
	],
	programs: 3,
	pauses: 1,
	passed: 1,
	ms: 60,
};

const runStory = (body: (s: Story.Steps<typeof SwarmPage>) => void): void =>
	Effect.gen(function* () {
		const s = yield* Story.make(SwarmPage, {});

		body(s);
	}).pipe(Effect.scoped, Effect.runSync);

describe("swarm page", () => {
	test("a run goes Idle, Running, Done and opens the first paused note", () => {
		runStory((s) => {
			s.send(SwarmMessage.ClickedRun());
			expect(s.model.phase).toEqual(SwarmPhase.Running());
			s.resolve(RunSwarm, SwarmMessage.GotRun({ run }));
			expect(s.model.phase).toEqual(SwarmPhase.Done({ run, open: Option.some(1) }));
			s.send(SwarmMessage.ClickedItem({ index: 1 }));
			expect(s.model.phase).toEqual(SwarmPhase.Done({ run, open: Option.none() }));
		});
	});

	test("a second click while running does nothing", () => {
		runStory((s) => {
			s.given({ phase: SwarmPhase.Running() }).send(SwarmMessage.ClickedRun()).expectNone();
			expect(s.model).toEqual({ phase: SwarmPhase.Running() });
		});
	});

	test("a failed run can be tried again", () => {
		runStory((s) => {
			s.send(SwarmMessage.ClickedRun()).resolve(RunSwarm, SwarmMessage.FailedRun({ reason: "offline" }));
			expect(s.model.phase).toEqual(SwarmPhase.Failed({ reason: "offline" }));
			s.send(SwarmMessage.ClickedRun());
			expect(s.model.phase).toEqual(SwarmPhase.Running());
			s.resolve(RunSwarm, SwarmMessage.GotRun({ run }));
		});
	});
});
