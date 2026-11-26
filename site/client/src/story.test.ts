import { Component } from "@effect/ui";
import { Story } from "@effect/ui/testing";
import { Effect, Option } from "effect";
import { describe, expect, test } from "vitest";
import { Finished, ProgramId, Running, type Snapshot, Waiting } from "../../shared/protocol";
import { Answer, Fetch, Kill, ShowProgram, Start } from "./command";
import { Playground } from "./main";
import { Message } from "./message";
import { Busy } from "./model";

const id = ProgramId.make("p-story");

const snapshot = (overrides: Partial<Snapshot>): Snapshot => ({
	id,
	outcome: Option.none(),
	steps: [],
	totalSteps: 1,
	kills: [],
	objects: 1,
	current: "obj-1",
	deltaBytes: 1815,
	baseSha: "sha",
	...overrides,
});

const waitingFor = (name: string, args: string, totalSteps: number) => snapshot({ outcome: Option.some(Waiting.make({ call: { name, args } })), totalSteps });

const isIdle = Busy.is("Idle");

const runStory = (body: (s: Story.Steps<typeof Playground>) => void): void =>
	Effect.gen(function* () {
		const s = yield* Story.make(Playground, { id, isNew: true });

		body(s);
	}).pipe(Effect.scoped, Effect.runSync);

describe("running a program", () => {
	test("Run starts the program in its object and puts the program id in the URL", () => {
		runStory((s) => {
			s.send(Message.ClickedRun()).expectExact(Start, ShowProgram);
			expect(Busy.is("Starting")(s.model.busy)).toBe(true);
			s.resolve(Start, Message.GotSnapshot({ snapshot: waitingFor("gh.list_issues", "{}", 1) }));
			s.resolve(ShowProgram, Component.noop);
			expect(isIdle(s.model.busy)).toBe(true);
			expect(Option.isSome(s.model.snapshot)).toBe(true);
		});
	});

	test("an empty program is refused before any request", () => {
		runStory((s) => {
			s.send(Message.EditedSource({ value: "" })).send(Message.ClickedRun()).expectNone();
			expect(s.model.notice).toEqual(Option.some("The program must be 1 to 8000 characters."));
			expect(isIdle(s.model.busy)).toBe(true);
		});
	});
});

describe("answering", () => {
	test("a new tool call pre-fills a suggested answer once, and keeps the visitor's edits after that", () => {
		const call = waitingFor("gh.list_issues", "{}", 1);

		runStory((s) => {
			s.send(Message.GotSnapshot({ snapshot: call }));
			expect(s.model.answerDraft).toContain('"desk card flicker"');
			s.send(Message.EditedAnswer({ value: "[]" })).send(Message.GotSnapshot({ snapshot: call }));
			expect(s.model.answerDraft).toBe("[]");
		});
	});

	test("Yes answers the pending call, and the next snapshot shows the next question", () => {
		runStory((s) => {
			s.send(Message.GotSnapshot({ snapshot: waitingFor("ask_user", '{"question":"close #41?"}', 2) }))
				.send(Message.ClickedQuickAnswer({ answer: "true" }))
				.expectExact(Answer)
				.resolve(Answer, Message.GotSnapshot({ snapshot: waitingFor("ask_user", '{"question":"close #42?"}', 3) }));
			expect(Option.map(s.model.snapshot, (shown) => shown.totalSteps)).toEqual(Option.some(3));
		});
	});

	test("a refused answer shows why and lets the visitor try again", () => {
		runStory((s) => {
			s.send(Message.GotSnapshot({ snapshot: waitingFor("ask_user", "{}", 2) }))
				.send(Message.SubmittedAnswer())
				.resolve(Answer, Message.FailedRequest({ reason: "That is not JSON: unexpected token" }));
			expect(s.model.notice).toEqual(Option.some("That is not JSON: unexpected token"));
			expect(isIdle(s.model.busy)).toBe(true);
		});
	});
});

describe("killing", () => {
	test("after a kill the page reads the stored state again", () => {
		runStory((s) => {
			s.send(Message.GotSnapshot({ snapshot: waitingFor("ask_user", "{}", 2) }))
				.send(Message.ClickedKill())
				.expectExact(Kill)
				.resolve(Kill, Message.CompletedKill())
				.expectExact(Fetch)
				.resolve(Fetch, Message.GotSnapshot({ snapshot: snapshot({ ...waitingFor("ask_user", "{}", 2), objects: 1, kills: [{ at: 1, afterStep: 2, object: "obj-1" }] }) }));
			expect(Option.map(s.model.snapshot, (shown) => shown.kills.length)).toEqual(Option.some(1));
		});
	});

	test("a running loop is polled, and a finished one is shown", () => {
		runStory((s) => {
			s.send(Message.GotSnapshot({ snapshot: snapshot({ outcome: Option.some(Running.make({})) }) }));
			expect(s.subscriptions).toEqual(["poll"]);
			s.send(Message.Polled())
				.expectExact(Fetch)
				.resolve(Fetch, Message.GotSnapshot({ snapshot: snapshot({ outcome: Option.some(Finished.make({ result: "{}" })), totalSteps: 25 }) }));
			expect(Option.map(s.model.snapshot, (shown) => shown.totalSteps)).toEqual(Option.some(25));
			expect(s.subscriptions).toEqual([]);
		});
	});
});
