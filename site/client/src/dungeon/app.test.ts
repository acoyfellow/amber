import { Story } from "@effect/ui/testing";
import { Effect, Option } from "effect";
import { describe, expect, test } from "vitest";
import { ProgramId, type Snapshot, Waiting } from "../../../shared/protocol";
import { DungeonAnswer, DungeonBusy, DungeonFetch, DungeonGame, DungeonKill, DungeonMessage, DungeonStart } from "./app";

const makeSnapshot = (id: ProgramId, overrides: Partial<Snapshot> = {}): Snapshot => ({
	id,
	outcome: Option.some(Waiting.make({ call: { name: "choose", args: JSON.stringify({ text: "A dusty chest sits in the corner.", options: ["Open it", "Kick it"] }) } })),
	steps: [],
	totalSteps: 1,
	kills: [],
	objects: 1,
	current: "obj-1",
	deltaBytes: 2400,
	baseSha: "sha",
	...overrides,
});

const runStory = (body: (s: Story.Steps<typeof DungeonGame>) => void): void =>
	Effect.gen(function* () {
		const s = yield* Story.make(DungeonGame, {});

		body(s);
	}).pipe(Effect.scoped, Effect.runSync);

describe("hero dungeon game", () => {
	test("starts, kills the DO, restores, and takes the next move", () => {
		runStory((s) => {
			s.send(DungeonMessage.ClickedPlay()).expectExact(DungeonStart);
			expect(DungeonBusy.is("Starting")(s.model.busy)).toBe(true);
			s.resolve(DungeonStart, DungeonMessage.GotSnapshot({ snapshot: makeSnapshot(s.model.id) }));
			expect(DungeonBusy.is("Idle")(s.model.busy)).toBe(true);

			s.send(DungeonMessage.ClickedKill())
				.expectExact(DungeonKill)
				.resolve(DungeonKill, DungeonMessage.CompletedKill())
				.expectExact(DungeonFetch)
				.resolve(DungeonFetch, DungeonMessage.GotSnapshot({ snapshot: makeSnapshot(s.model.id, { kills: [{ at: 1, afterStep: 1, object: "obj-1" }] }) }));
			expect(s.model.justKilled).toBe(true);

			s.send(DungeonMessage.PickedOption({ index: 0 }))
				.expectExact(DungeonAnswer)
				.resolve(DungeonAnswer, DungeonMessage.GotSnapshot({ snapshot: makeSnapshot(s.model.id, { objects: 2, totalSteps: 2 }) }));
			expect(s.model.justKilled).toBe(false);
			expect(Option.map(s.model.snapshot, (current) => current.objects)).toEqual(Option.some(2));
		});
	});
});
