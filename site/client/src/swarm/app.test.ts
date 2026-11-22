import { Option } from "effect";
import { Command, given, message, model, story } from "foldkit/story";
import { describe, expect, test } from "vitest";
import { Decided, Escalated, Pass, Reject, type SwarmRun } from "../../../shared/swarm";
import { initialSwarmModel, RunSwarm, SwarmMessage, SwarmPhase, swarmUpdate } from "./app";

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

describe("swarm page", () => {
	test("a run goes Idle, Running, Done and opens the first paused note", () => {
		story(
			swarmUpdate,
			given(initialSwarmModel),
			message(SwarmMessage.ClickedRun()),
			model((current) => expect(current.phase).toEqual(SwarmPhase.Running())),
			Command.resolve(RunSwarm(), SwarmMessage.GotRun({ run })),
			model((current) => expect(current.phase).toEqual(SwarmPhase.Done({ run, open: Option.some(1) }))),
			message(SwarmMessage.ClickedItem({ index: 1 })),
			model((current) => expect(current.phase).toEqual(SwarmPhase.Done({ run, open: Option.none() }))),
		);
	});

	test("a second click while running does nothing", () => {
		expect(swarmUpdate({ phase: SwarmPhase.Running() }, SwarmMessage.ClickedRun())).toEqual({ model: { phase: SwarmPhase.Running() } });
	});

	test("a failed run can be tried again", () => {
		story(
			swarmUpdate,
			given(initialSwarmModel),
			message(SwarmMessage.ClickedRun()),
			Command.resolve(RunSwarm(), SwarmMessage.FailedRun({ reason: "offline" })),
			model((current) => expect(current.phase).toEqual(SwarmPhase.Failed({ reason: "offline" }))),
			message(SwarmMessage.ClickedRun()),
			model((current) => expect(current.phase).toEqual(SwarmPhase.Running())),
			Command.resolve(RunSwarm(), SwarmMessage.GotRun({ run })),
		);
	});
});
