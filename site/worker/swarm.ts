import { Match, Option, Predicate, Schema } from "effect";
import { DurableScript, external, memoryStorage, type Outcome, read } from "../../src";
import wasm from "../../engine/dq.wasm";
import { CAREFUL_AGENT, Decided, Escalated, isEscalated, isPass, Pass, type Priority, QUICK_AGENT, Reject, type Route, type SwarmItem, type SwarmRun } from "../shared/swarm";

const ANSWER_KEY: ReadonlyArray<{ readonly note: string; readonly expected: Priority }> = [
	{ note: "customer checkout depends on it", expected: "urgent" },
	{ note: "pages on-call if this goes down", expected: "urgent" },
	{ note: "exec dashboard reads from this in real time", expected: "urgent" },
	{ note: "this one cannot be offline, ever", expected: "urgent" },
	{ note: "used by the reporting team daily", expected: "normal" },
	{ note: "important but has a fallback", expected: "normal" },
	{ note: "standard internal service", expected: "normal" },
	{ note: "page during the day, not at night", expected: "normal" },
	{ note: "nobody will notice for a week", expected: "low" },
	{ note: "only used in demos", expected: "low" },
	{ note: "internal toy, ignore alerts", expected: "low" },
	{ note: "best effort, no SLA", expected: "low" },
];

const Decision = Schema.Struct({ label: Schema.String, by: Schema.String });

type Decision = typeof Decision.Type;

const decodeDecision = Schema.decodeUnknownOption(Decision);

const isRunning = Predicate.isTagged("Running");

type Agent = { readonly script: DurableScript; readonly outcome: Outcome };

const MAX_SLICES = 200;

const spawn = async (name: string, source: string, note: string): Promise<Agent> => {
	const script = new DurableScript({
		programId: `${name}-${crypto.randomUUID()}`,
		storage: memoryStorage(),
		wasm,
		budgetTicks: 500,
		tools: { note: read(Schema.Unknown, () => note), ask_up: external(Schema.Unknown) },
	});

	return { script, outcome: await settle(script, await script.run(source)) };
};

const settle = async (script: DurableScript, first: Outcome): Promise<Outcome> => {
	let outcome = first;

	for (let slice = 0; isRunning(outcome) && slice < MAX_SLICES; slice++) outcome = await script.alarm();

	return outcome;
};

const decisionOf = (outcome: Outcome): Decision =>
	Match.value(outcome).pipe(
		Match.tagsExhaustive({
			Finished: ({ result }) => Option.getOrElse(decodeDecision(result), () => ({ label: "none", by: "bad result" })),
			Failed: ({ message }) => ({ label: "none", by: `failed: ${message}` }),
			Waiting: () => ({ label: "none", by: "still waiting" }),
			Running: () => ({ label: "none", by: "still running" }),
		}),
	);

const pauseBytesOf = async (script: DurableScript): Promise<number> => Option.match(await script.status(), { onNone: () => 0, onSome: (status) => status.snapshotBytes });

const escalate = async (quick: Agent, note: string, events: Array<string>): Promise<{ readonly final: Outcome; readonly route: Route }> => {
	if (!Predicate.isTagged(quick.outcome, "Waiting")) {
		events.push(`quick agent: sure, finished with ${decisionOf(quick.outcome).label}`);

		return { final: quick.outcome, route: Decided.make({}) };
	}

	const paused = quick.outcome;
	const pauseBytes = await pauseBytesOf(quick.script);
	events.push(`quick agent: not sure, paused at tool("${paused.name}"), ${pauseBytes} bytes saved`);
	events.push("orchestrator: start careful agent with the same note");
	const careful = await spawn("careful", CAREFUL_AGENT, note);
	const answer = decisionOf(careful.outcome);
	events.push(`careful agent: finished with ${answer.label}`);
	events.push("orchestrator: answer the quick agent's pause with that decision");
	const final = await settle(quick.script, await quick.script.answer(paused.token, answer));
	events.push("quick agent: resumed and finished");

	return { final, route: Escalated.make({ pauseBytes }) };
};

const decide = async (note: string, expected: Priority): Promise<SwarmItem> => {
	const events: Array<string> = [`orchestrator: start quick agent on "${note}"`];
	const quick = await spawn("quick", QUICK_AGENT, note);
	const { final, route } = await escalate(quick, note, events);
	const decision = decisionOf(final);
	const verdict = decision.label === expected ? Pass.make({}) : Reject.make({ expected });
	events.push(`verifier: ${isPass(verdict) ? "pass" : `reject, expected ${expected}`}`);

	return { note, label: decision.label, by: decision.by, route, verdict, events };
};

export const runSwarm = async (): Promise<SwarmRun> => {
	const started = Date.now();
	const items = await Promise.all(ANSWER_KEY.map(({ note, expected }) => decide(note, expected)));
	const pauses = items.filter((item) => isEscalated(item.route)).length;

	return {
		items,
		programs: items.length + pauses,
		pauses,
		passed: items.filter((item) => isPass(item.verdict)).length,
		ms: Date.now() - started,
	};
};
