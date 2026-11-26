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
	test("auto-runs preflight, pauses at staging gate, survives kill, and halts on refusal", () => {
		runStory((s) => {
			const id = s.model.id;
			const checkWaiting = makeSnapshot(id, Option.some(Waiting.make({ call: { name: "check", args: "{}" } })), { totalSteps: 1 });

			const approveStaging = makeSnapshot(
				id,
				Option.some(
					Waiting.make({
						call: {
							name: "approve",
							args: JSON.stringify({ target: "staging", account: "29db7c74", command: "wrangler deploy --env staging" }),
						},
					}),
				),
				{ totalSteps: 2 },
			);

			const deployStaging = makeSnapshot(
				id,
				Option.some(Waiting.make({ call: { name: "deploy", args: JSON.stringify({ target: "staging", account: "29db7c74" }) } })),
				{ totalSteps: 3 },
			);

			const approveProd = makeSnapshot(
				id,
				Option.some(
					Waiting.make({
						call: {
							name: "approve",
							args: JSON.stringify({ target: "production", account: "29db7c74", command: "CLOUDFLARE_ACCOUNT_ID=29db7c74 wrangler deploy" }),
						},
					}),
				),
				{ totalSteps: 4, objects: 2, current: "bbbb2222", kills: [{ at: 1, afterStep: 4, object: "aaaa1111" }] },
			);

			const halted = makeSnapshot(
				id,
				Option.some(
					Finished.make({
						result: JSON.stringify({
							status: "halted",
							at: "production",
							reason: "outside deploy window",
							shipped: [{ target: "staging", version: "stg-88a84df4" }],
						}),
					}),
				),
				{ totalSteps: 5, objects: 2, current: "bbbb2222" },
			);

			s.expectExact(AgentStart);
			s.resolve(AgentStart, AgentMessage.GotSnapshot({ snapshot: checkWaiting }))
				.expectExact(AgentAnswer)
				.resolve(AgentAnswer, AgentMessage.GotSnapshot({ snapshot: approveStaging }));
			expect(AgentBusy.is("Idle")(s.model.busy)).toBe(true);

			s.send(AgentMessage.ClickedApprove())
				.expectExact(AgentAnswer)
				.resolve(AgentAnswer, AgentMessage.GotSnapshot({ snapshot: deployStaging }))
				.expectExact(AgentAnswer)
				.resolve(AgentAnswer, AgentMessage.GotSnapshot({ snapshot: approveProd }));
			expect(Option.map(s.model.snapshot, (snap) => snap.totalSteps)).toEqual(Option.some(4));

			s.send(AgentMessage.ClickedKill())
				.expectExact(AgentKill)
				.resolve(AgentKill, AgentMessage.CompletedKill())
				.expectExact(AgentFetch)
				.resolve(AgentFetch, AgentMessage.GotSnapshot({ snapshot: approveProd }));
			expect(s.model.justKilled).toBe(true);

			s.send(AgentMessage.ClickedRefuse()).expectExact(AgentAnswer).resolve(AgentAnswer, AgentMessage.GotSnapshot({ snapshot: halted }));
			expect(s.model.justKilled).toBe(false);
			expect(Option.map(s.model.snapshot, (snap) => snap.outcome)).toEqual(Option.some(halted.outcome));
		});
	});
});
