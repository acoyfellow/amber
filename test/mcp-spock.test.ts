import { execFileSync } from "node:child_process";
import { existsSync, mkdirSync, rmSync, writeFileSync } from "node:fs";
import { homedir, tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { Option, Result, Schema } from "effect";
import { describe, expect, it } from "vitest";
import { buildAskIdempotencyKey, isTimerWaitCall, validateCallbackUrl } from "../site/shared/callback";
import { AnswerOutcomeJson, BadAnswer, Failed, Finished, isLive, isWaiting, type Kill, NotWaiting, type Outcome, ProgramId, type Snapshot, SnapshotJson, type Step, type Trigger, Waiting } from "../site/shared/protocol";
import { type AmberMcpEnv, handleAmberMcp } from "../site/worker/mcp";
import { DurableScript, external, memoryStorage, type Outcome as AmberOutcome, type Tools, write } from "../src";
import { wasm } from "./support";

const findBinary = (name: string): string | null => {
	const local = join(homedir(), ".local/bin", name);
	if (existsSync(local)) return local;
	const pathDirs = (process.env.PATH ?? "").split(":");
	for (const dir of pathDirs) {
		const candidate = join(dir, name);
		if (dir && existsSync(candidate)) return candidate;
	}
	return null;
};

const SPOCK_BIN = findBinary("spock");
const SEMGUARD_BIN = findBinary("semguard");
const REPO = resolve(__dirname, "..");
const SPEC = join(REPO, "specs/amber_program.spock");

const encodeSnapshot = Schema.encodeSync(SnapshotJson);
const encodeAnswer = Schema.encodeSync(AnswerOutcomeJson);
const checkJson = Schema.decodeUnknownOption(Schema.fromJsonString(Schema.Json));

const ANY_TOOL = external(Schema.Unknown);
const CHECKPOINT_TOOL = write(Schema.Unknown, (args, context) => {
	const rec = typeof args === "object" && args !== null && !Array.isArray(args) ? (args as Record<string, unknown>) : {};
	const label = typeof rec.label === "string" ? rec.label : `step-${context.step}`;
	return { saved: label, step: context.step, at: 1_000_000, ...(rec.data !== undefined ? { data: rec.data } : {}) };
});

const siteTools: Tools = new Proxy(
	{ checkpoint: CHECKPOINT_TOOL },
	{ get: (target, prop) => (typeof prop === "string" && prop in target ? target[prop as keyof typeof target] : ANY_TOOL) },
);

const toProtocol = (outcome: AmberOutcome): Outcome => {
	switch (outcome._tag) {
		case "Waiting":
			return Waiting.make({ call: { name: outcome.name, args: JSON.stringify(outcome.args ?? null) } });
		case "Running":
			return { _tag: "Running" };
		case "Finished":
			return Finished.make({ result: typeof outcome.result === "string" ? outcome.result : JSON.stringify(outcome.result ?? null) });
		case "Failed":
			return Failed.make({ reason: `${outcome.error}: ${outcome.message}` });
	}
};

const createFakeMcpEnv = (): AmberMcpEnv => {
	const programs = new Map<
		string,
		{
			readonly storage: ReturnType<typeof memoryStorage>;
			outcome: Option.Option<Outcome>;
			token: string | null;
			steps: Step[];
			totalSteps: number;
			kills: Kill[];
			answeredKeys: Record<string, string>;
		}
	>();

	const stateFor = (id: string) => {
		let existing = programs.get(id);
		if (!existing) {
			existing = {
				storage: memoryStorage(),
				outcome: Option.none(),
				token: null,
				steps: [],
				totalSteps: 0,
				kills: [],
				answeredKeys: {},
			};
			programs.set(id, existing);
		}
		return existing;
	};

	const buildSnap = (id: string): Snapshot => {
		const st = stateFor(id);
		return {
			id: ProgramId.make(id),
			outcome: st.outcome,
			steps: st.steps,
			totalSteps: st.totalSteps,
			kills: st.kills,
			objects: 1 + st.kills.length,
			current: `obj-${st.kills.length + 1}`,
			deltaBytes: Option.exists(st.outcome, isLive) ? 1024 : 0,
			baseSha: "sha",
		};
	};

	const runStep = async (id: string, trigger: Trigger, ans: Option.Option<string>, work: (script: DurableScript) => Promise<AmberOutcome>) => {
		const st = stateFor(id);
		const script = new DurableScript({
			programId: id,
			storage: st.storage,
			tools: siteTools,
			wasm,
		});
		const amber = await work(script);
		const out = toProtocol(amber);
		st.outcome = Option.some(out);
		st.token = amber._tag === "Waiting" ? amber.token : null;
		st.totalSteps += 1;
		st.steps.push({
			n: st.totalSteps,
			at: Date.now(),
			trigger,
			answer: ans,
			outcome: out,
			deltaBytes: isLive(out) ? 1024 : 0,
			object: `obj-${st.kills.length + 1}`,
			ms: 1,
			logs: [],
		});
	};

	return {
		PROGRAM: {
			getByName: (id: string) => ({
				snapshot: async () => encodeSnapshot(buildSnap(id)),
				start: async (_id: string, source: string) => {
					programs.delete(id);
					await runStep(id, "start", Option.none(), (s) => s.run(source));
					return encodeSnapshot(buildSnap(id));
				},
				answer: async (_id: string, answer: string, idempotencyKey: string | null = null) => {
					const st = stateFor(id);
					if (Option.exists(st.outcome, (o) => o._tag === "Failed" && o.reason.startsWith("Killed:"))) {
						return encodeAnswer(Result.fail(new NotWaiting({ state: "Killed" })));
					}
					if (idempotencyKey && idempotencyKey in st.answeredKeys) {
						return encodeAnswer(Result.succeed(buildSnap(id)));
					}
					if (!Option.exists(st.outcome, isWaiting) || st.token === null) {
						return encodeAnswer(Result.fail(new NotWaiting({ state: Option.match(st.outcome, { onNone: () => "empty", onSome: (o) => o._tag }) })));
					}
					const parsed = checkJson(answer);
					if (Option.isNone(parsed)) {
						return encodeAnswer(Result.fail(new BadAnswer({ reason: "not JSON" })));
					}
					const tok = st.token;
					await runStep(id, "answer", Option.some(answer), (s) => s.answer(tok, parsed.value));
					if (idempotencyKey) {
						st.answeredKeys[idempotencyKey] = tok;
					}
					return encodeAnswer(Result.succeed(buildSnap(id)));
				},
				cancel: async () => {
					const st = stateFor(id);
					st.outcome = Option.some(Failed.make({ reason: "Killed: cancelled via amber_kill" }));
					st.token = null;
					st.kills.push({ at: Date.now(), afterStep: st.totalSteps, object: `obj-${st.kills.length + 1}` });
					return encodeSnapshot(buildSnap(id));
				},
				kill: async () => {
					const st = stateFor(id);
					st.kills.push({ at: Date.now(), afterStep: st.totalSteps, object: `obj-${st.kills.length + 1}` });
					throw new Error("killed on request");
				},
			}),
		} as unknown as AmberMcpEnv["PROGRAM"],
	};
};

const callMcp = async (env: AmberMcpEnv, name: string, args: Record<string, unknown>) => {
	const res = await handleAmberMcp(
		new Request("https://amber.customer0.dev/mcp", {
			method: "POST",
			headers: { "content-type": "application/json" },
			body: JSON.stringify({
				jsonrpc: "2.0",
				id: 1,
				method: "tools/call",
				params: { name, arguments: args },
			}),
		}),
		env,
	);
	const rpc = (await res.json()) as { result: { content: Array<{ text: string }>; isError?: boolean } };
	return {
		isError: Boolean(rpc.result.isError),
		payload: JSON.parse(rpc.result.content[0]?.text ?? "{}") as Record<string, unknown>,
	};
};

describe("Amber MCP: checkpoint auto-resolve, terminal amber_kill, pendingAsk idempotency, spock, and semguard", () => {
	it("auto-resolves tool('checkpoint', ...) as a write tool and continues without parking in Waiting", async () => {
		const env = createFakeMcpEnv();
		const res = await callMcp(env, "amber_start", {
			id: "checkpoint-auto",
			source: `
				const c1 = await tool("checkpoint", { label: "phase-1", data: { count: 3 } });
				const c2 = await tool("checkpoint", { label: "phase-2" });
				return { c1: c1.saved, c2: c2.saved, done: true };
			`,
		});
		expect(res.isError).toBe(false);
		const outcome = res.payload.outcome as { _tag: string; result?: string };
		expect(outcome._tag).toBe("Finished");
		expect(JSON.parse(outcome.result ?? "{}")).toEqual({ c1: "phase-1", c2: "phase-2", done: true });
		expect(res.payload.pendingAsk).toBeNull();
	});

	it("exposes structured pendingAsk on tool('ask', ...) and supports idempotent amber_answer retries", async () => {
		const env = createFakeMcpEnv();
		const startRes = await callMcp(env, "amber_start", {
			id: "hitl-bridge",
			source: `
				await tool("checkpoint", { label: "before-ask" });
				const decision = await tool("ask", { question: "Deploy v0.2 to production?", options: ["approve", "hold"] });
				return { decision };
			`,
		});
		expect(startRes.isError).toBe(false);
		const outcome1 = startRes.payload.outcome as { _tag: string };
		expect(outcome1._tag).toBe("Waiting");

		const pendingAsk = startRes.payload.pendingAsk as {
			idempotencyKey: string;
			tool: string;
			question: string;
			options: string[];
			callbackContract: { resumeEndpoint: string; resumeMcpTool: string };
		};
		expect(pendingAsk).not.toBeNull();
		expect(pendingAsk.tool).toBe("ask");
		expect(pendingAsk.question).toBe("Deploy v0.2 to production?");
		expect(pendingAsk.options).toEqual(["approve", "hold"]);
		expect(pendingAsk.callbackContract.resumeEndpoint).toBe("/api/p/hitl-bridge/answer");
		expect(pendingAsk.callbackContract.resumeMcpTool).toBe("amber_answer");

		const ans1 = await callMcp(env, "amber_answer", {
			id: "hitl-bridge",
			answer: "approve",
			idempotencyKey: pendingAsk.idempotencyKey,
		});
		expect(ans1.isError).toBe(false);
		expect((ans1.payload.outcome as { _tag: string })._tag).toBe("Finished");

		const duplicateRetry = await callMcp(env, "amber_answer", {
			id: "hitl-bridge",
			answer: "approve",
			idempotencyKey: pendingAsk.idempotencyKey,
		});
		expect(duplicateRetry.isError).toBe(false);
		expect((duplicateRetry.payload.outcome as { _tag: string })._tag).toBe("Finished");
	});

	it("treats amber_kill as terminal (clears pendingAsk, sets outcome Killed, and rejects subsequent amber_answer with isError:true) and does not surface wait as pendingAsk", async () => {
		const env = createFakeMcpEnv();
		const startWait = await callMcp(env, "amber_start", {
			id: "msn-f62-kill-t6",
			source: `await tool("wait", { ms: 600000 }); return { late: true };`,
		});
		expect(startWait.isError).toBe(false);
		expect((startWait.payload.outcome as { _tag: string })._tag).toBe("Waiting");
		expect(startWait.payload.pendingAsk).toBeNull();

		const killRes = await callMcp(env, "amber_kill", { id: "msn-f62-kill-t6" });
		expect(killRes.isError).toBe(false);
		expect(killRes.payload.ok).toBe(true);
		expect(killRes.payload.killed).toBe(true);
		expect(killRes.payload.killsCount).toBe(1);
		expect(killRes.payload.pendingAsk).toBeNull();
		expect((killRes.payload.outcome as { _tag: string })._tag).toBe("Killed");

		const answerAfterKill = await callMcp(env, "amber_answer", {
			id: "msn-f62-kill-t6",
			answer: true,
		});
		expect(answerAfterKill.isError).toBe(true);
		expect(answerAfterKill.payload.ok).toBe(false);

		const snapAfter = await callMcp(env, "amber_snapshot", { id: "msn-f62-kill-t6" });
		expect(snapAfter.isError).toBe(false);
		expect((snapAfter.payload.outcome as { _tag: string })._tag).toBe("Killed");
		expect(snapAfter.payload.pendingAsk).toBeNull();
	});

	it("rejects SSRF, private IP, credentialed, and non-HTTPS callbackUrl values while allowing public HTTPS and local dev", async () => {
		expect(Result.isSuccess(validateCallbackUrl("https://my-ax.example/webhooks/amber"))).toBe(true);
		expect(Result.isSuccess(validateCallbackUrl("http://127.0.0.1:8787/hook"))).toBe(true);
		expect(Result.isSuccess(validateCallbackUrl("http://localhost:8787/hook"))).toBe(true);

		const badUrls = [
			"http://169.254.169.254/latest/meta-data/",
			"http://10.0.0.1/internal",
			"https://192.168.1.5/hook",
			"https://user:pass@my-ax.example/hook",
			"https://service.internal/hook",
			"https://box.local/hook",
			"http://my-ax.example/hook",
			"ftp://my-ax.example/hook",
			"not-a-url",
		];
		for (const url of badUrls) {
			expect(Result.isFailure(validateCallbackUrl(url)), url).toBe(true);
		}

		expect(isTimerWaitCall("wait")).toBe(true);
		expect(isTimerWaitCall("sleep")).toBe(true);
		expect(isTimerWaitCall("ask")).toBe(false);
		expect(buildAskIdempotencyKey("demo", 2, "ask")).toBe("amber:demo:step:2:ask");

		const env = createFakeMcpEnv();
		const rejected = await callMcp(env, "amber_start", {
			id: "ssrf-guard",
			source: `return { ok: true };`,
			callbackUrl: "http://169.254.169.254/latest/meta-data/",
		});
		expect(rejected.isError).toBe(true);
		expect(rejected.payload.ok).toBe(false);
	});

	it.skipIf(!SPOCK_BIN)("passes spock test, spock prove, and real-execution spock trace on specs/amber_program.spock with 100% action and field coverage", async () => {
		const spockBin = SPOCK_BIN!;
		const testOut = execFileSync(spockBin, ["test", SPEC], { encoding: "utf8" });
		expect(testOut).toContain("4 passed, 0 failed");

		const proveOut = execFileSync(spockBin, ["prove", SPEC, "--model", "amber_enforced"], { encoding: "utf8" });
		expect(proveOut).toContain("obligations");

		const env = createFakeMcpEnv();
		const progId = "spock-live-trace";
		const traceEvents: Array<{ action?: string; args?: unknown[]; state: Record<string, unknown> }> = [
			{
				state: {
					state: "Empty",
					checkpoints_saved: 0,
					pending_token: 0,
					answered_token: 0,
					kills_recorded: 0,
					has_pending_ask: false,
					checkpoint_wedged_in_waiting: false,
					duplicate_answer_rejected: false,
					resumed_after_kill: false,
				},
			},
		];

		const startAsk = await callMcp(env, "amber_start", {
			id: progId,
			source: `
				await tool("checkpoint", { label: "c1" });
				const ok = await tool("ask", { question: "continue?" });
				await tool("wait", { ms: 60000 });
				return { ok };
			`,
		});
		expect(startAsk.isError).toBe(false);
		const askOutcome = startAsk.payload.outcome as { _tag: string; call?: { name: string } };
		const askPending = startAsk.payload.pendingAsk as { idempotencyKey: string } | null;
		expect(askOutcome._tag).toBe("Waiting");
		expect(askOutcome.call?.name).toBe("ask");
		expect(askPending).not.toBeNull();
		traceEvents.push({
			action: "start_program",
			args: [],
			state: { state: "Running", checkpoints_saved: 0, pending_token: 0, has_pending_ask: false },
		});
		traceEvents.push({
			action: "tool_checkpoint",
			args: [],
			state: { state: "Running", checkpoints_saved: 1, checkpoint_wedged_in_waiting: askOutcome.call?.name === "checkpoint" },
		});
		traceEvents.push({
			action: "tool_ask_pause",
			args: [],
			state: { state: "WaitingAsk", pending_token: 1, has_pending_ask: askPending !== null },
		});

		const ansRes = await callMcp(env, "amber_answer", {
			id: progId,
			answer: true,
			idempotencyKey: askPending!.idempotencyKey,
		});
		expect(ansRes.isError).toBe(false);
		const waitOutcome = ansRes.payload.outcome as { _tag: string; call?: { name: string } };
		expect(waitOutcome._tag).toBe("Waiting");
		expect(waitOutcome.call?.name).toBe("wait");
		expect(ansRes.payload.pendingAsk).toBeNull();
		traceEvents.push({
			action: "answer_ask",
			args: [],
			state: { state: "Running", answered_token: 1, has_pending_ask: false, resumed_after_kill: false },
		});

		const dupRes = await callMcp(env, "amber_answer", {
			id: progId,
			answer: true,
			idempotencyKey: askPending!.idempotencyKey,
		});
		expect(dupRes.isError).toBe(false);
		traceEvents.push({
			action: "duplicate_answer_retry",
			args: [],
			state: { state: "Running", duplicate_answer_rejected: dupRes.isError },
		});
		traceEvents.push({
			action: "tool_wait_timer",
			args: [],
			state: { state: "WaitingTimer", pending_token: 2, has_pending_ask: ansRes.payload.pendingAsk !== null },
		});

		const killRes = await callMcp(env, "amber_kill", { id: progId });
		expect(killRes.isError).toBe(false);
		expect(killRes.payload.ok).toBe(true);
		expect((killRes.payload.outcome as { _tag: string })._tag).toBe("Killed");
		expect(killRes.payload.pendingAsk).toBeNull();
		traceEvents.push({
			action: "kill_program",
			args: [],
			state: {
				state: "Killed",
				pending_token: 0,
				has_pending_ask: killRes.payload.pendingAsk !== null,
				kills_recorded: killRes.payload.killsCount,
			},
		});

		const failRun = await callMcp(env, "amber_start", {
			id: progId,
			source: `const broken = ;`,
		});
		expect((failRun.payload.outcome as { _tag: string })._tag).toBe("Failed");
		traceEvents.push({
			action: "start_program",
			args: [],
			state: { state: "Running", checkpoints_saved: 0, pending_token: 0, answered_token: 0, kills_recorded: killRes.payload.killsCount },
		});
		traceEvents.push({
			action: "fail_program",
			args: [],
			state: { state: "Failed", has_pending_ask: failRun.payload.pendingAsk !== null },
		});

		const finishRun = await callMcp(env, "amber_start", {
			id: progId,
			source: `return { done: true };`,
		});
		expect((finishRun.payload.outcome as { _tag: string })._tag).toBe("Finished");
		traceEvents.push({
			action: "start_program",
			args: [],
			state: { state: "Running" },
		});
		traceEvents.push({
			action: "finish_program",
			args: [],
			state: { state: "Finished", has_pending_ask: finishRun.payload.pendingAsk !== null },
		});

		const dir = join(tmpdir(), `amber-spock-${Date.now()}`);
		mkdirSync(dir, { recursive: true });
		const tracePath = join(dir, "trace.jsonl");
		try {
			writeFileSync(tracePath, `${traceEvents.map((e) => JSON.stringify(e)).join("\n")}\n`);
			const traceOut = execFileSync(
				spockBin,
				["trace", SPEC, tracePath, "--model", "amber_enforced", "--require-all-actions", "--require-all-fields"],
				{ encoding: "utf8" },
			);
			expect(traceOut).toContain("a behavior matches all 12 states");
		} finally {
			rmSync(dir, { recursive: true, force: true });
		}
	});

	it.skipIf(!SEMGUARD_BIN)("passes semguard check with 0 violations across all 4 Datalog architecture rules", () => {
		const out = execFileSync(SEMGUARD_BIN!, ["check", "--no-server", "--root", REPO], { encoding: "utf8" });
		expect(out).toContain("No violations from 4 rules");
	});
});
