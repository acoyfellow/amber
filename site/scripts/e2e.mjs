import { spawn } from "node:child_process";
import { mkdirSync, readFileSync, rmSync } from "node:fs";
import { createServer } from "node:http";
import assert from "node:assert/strict";

const PORT = Number(process.env.PORT ?? 8799);
const ORIGIN = `http://127.0.0.1:${PORT}`;
const STATE = "site/.wrangler/e2e-state";
const program = (name) => readFileSync(new URL(`../programs/${name}.ts`, import.meta.url), "utf8");

let server = null;
let boots = 0;

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

const up = async () => {
	boots += 1;
	server = spawn("./node_modules/.bin/wrangler", ["dev", "--port", String(PORT), "--ip", "127.0.0.1", "--persist-to", STATE, "-c", "site/wrangler.jsonc"], {
		stdio: ["ignore", "pipe", "pipe"],
		detached: true,
		env: { ...process.env, WRANGLER_SEND_METRICS: "false", CI: "1" },
	});
	let log = "";
	server.stdout.on("data", (chunk) => (log += chunk));
	server.stderr.on("data", (chunk) => (log += chunk));
	for (let attempt = 0; attempt < 120; attempt++) {
		const ready = await fetch(`${ORIGIN}/mcp`).then(
			async (response) => response.ok && (await response.json()).name === "amber",
			() => false,
		);
		if (ready) return;
		await sleep(500);
	}
	throw new Error(`wrangler dev did not start:\n${log.slice(-3000)}`);
};

const down = async () => {
	if (server === null) return;
	try {
		process.kill(-server.pid, "SIGKILL");
	} catch {}
	server = null;
	await sleep(800);
};

const api = async (path, body, method = "POST") => {
	const response = await fetch(`${ORIGIN}/api/p/${path}`, { method, body });
	return { status: response.status, body: await response.json() };
};

const state = (id) => api(id, undefined, "GET").then((reply) => reply.body);

const outcome = (snapshot) => snapshot.outcome;

const show = (label, snapshot) => {
	const step = snapshot.steps.at(-1);
	const value = snapshot.outcome?._tag === "Waiting" ? `${snapshot.outcome.call.name} ${snapshot.outcome.call.args}` : JSON.stringify(snapshot.outcome).slice(0, 80);
	console.log(`  ${label.padEnd(18)} ${String(snapshot.outcome?._tag).padEnd(9)} ${value.slice(0, 70).padEnd(72)} delta=${step?.deltaBytes}B obj=${step?.object} ${step?.ms}ms`);
	for (const line of step?.logs ?? []) console.log(`${"".padEnd(22)}[script] ${line}`);
};

rmSync(STATE, { recursive: true, force: true });
mkdirSync("site/.wrangler", { recursive: true });

try {
	console.log("== approvals.ts: tool() calls, with workerd SIGKILLed and ctx.abort() between steps");
	await up();
	let snap = (await api("e2e-approvals/start", program("approvals"))).body;
	show("start", snap);
	assert.equal(outcome(snap)._tag, "Waiting");
	assert.equal(outcome(snap).call.name, "gh.list_issues");

	await down();
	await up();
	snap = (await api("e2e-approvals/answer", JSON.stringify([{ id: 41, title: "desk card flicker", labels: [] }, { id: 42, title: "dup recipe", labels: ["bug"] }]))).body;
	show("answer(issues)", snap);
	assert.equal(outcome(snap).call.name, "ask_user");
	assert.match(outcome(snap).call.args, /#41/);

	const killed = await api("e2e-approvals/kill");
	assert.equal(killed.body.killed, true);
	snap = (await api("e2e-approvals/answer", "true")).body;
	show("answer(true)", snap);
	assert.match(outcome(snap).call.args, /#42/);

	snap = (await api("e2e-approvals/answer", "false")).body;
	show("answer(false)", snap);
	assert.equal(outcome(snap)._tag, "Finished");
	assert.deepEqual(JSON.parse(outcome(snap).result).decided, [
		{ id: 41, action: "close" },
		{ id: 42, action: "triage" },
	]);
	assert.equal(snap.kills.length, 1);
	assert.ok(snap.objects >= 3, `expected at least 3 Durable Object instances, got ${snap.objects}`);
	console.log(`  -> finished across ${snap.objects} Durable Object instances, ${snap.kills.length} ctx.abort(), 1 workerd SIGKILL`);

	const late = await api("e2e-approvals/answer", "true");
	assert.equal(late.status, 409);
	assert.equal(JSON.parse(late.body.error)._tag, "NotWaiting");
	console.log("  -> answering a finished program is refused: NotWaiting");

	const bad = await api("e2e-approvals/start", "const x: number = ;");
	assert.equal(outcome(bad.body)._tag, "Failed");
	console.log(`  -> a syntax error is a Failed outcome: ${outcome(bad.body).reason.split("\n")[0]}`);

	console.log("\n== loop.ts: a CPU-bound loop, sliced by a tick budget and continued by alarms; workerd SIGKILLed mid-run");
	snap = (await api("e2e-loop/start", program("loop"))).body;
	show("start", snap);
	assert.equal(outcome(snap)._tag, "Running");
	for (let wait = 0; wait < 40 && (await state("e2e-loop")).totalSteps < 6; wait++) await sleep(100);
	const before = await state("e2e-loop");
	assert.equal(outcome(before)._tag, "Running", "the loop finished before the kill; widen the slice gap");
	await down();
	console.log(`  workerd SIGKILLed at step ${before.totalSteps}`);
	await up();
	for (let wait = 0; wait < 240; wait++) {
		snap = await state("e2e-loop");
		if (outcome(snap)._tag !== "Running") break;
		await sleep(250);
	}
	show("final", snap);
	assert.equal(outcome(snap)._tag, "Finished");
	let sum = 0n;
	for (let index = 0; index < 3_000_000; index++) sum += BigInt(index % 1000);
	assert.equal(JSON.parse(outcome(snap).result).sum, sum.toString());
	assert.ok(snap.totalSteps > before.totalSteps);
	console.log(`  -> ${snap.totalSteps} slices across ${snap.objects} Durable Object instances; sum ${sum} matches V8`);

	console.log("\n== /mcp: checkpoint auto-resolve, zero-polling webhook push -> amber_answer, alarm-sliced ask, SSRF guard, and terminal amber_kill");
	const callMcp = async (name, args) => {
		const response = await fetch(`${ORIGIN}/mcp`, {
			method: "POST",
			headers: { "content-type": "application/json" },
			body: JSON.stringify({ jsonrpc: "2.0", id: 1, method: "tools/call", params: { name, arguments: args } }),
		});
		const rpc = await response.json();
		return { status: response.status, isError: Boolean(rpc.result?.isError), payload: JSON.parse(rpc.result.content[0].text) };
	};

	const cp = await callMcp("amber_start", {
		id: "e2e-mcp-cp",
		source: `await tool("checkpoint", { step: "start" }); return { ok: true, tick: 2 };`,
	});
	assert.equal(cp.isError, false);
	assert.equal(cp.payload.outcome._tag, "Finished");
	assert.deepEqual(JSON.parse(cp.payload.outcome.result), { ok: true, tick: 2 });
	assert.equal(cp.payload.pendingAsk, null);

	const ssrf = await callMcp("amber_start", {
		id: "e2e-mcp-ssrf",
		source: `return { ok: true };`,
		callbackUrl: "http://169.254.169.254/latest/meta-data/",
	});
	assert.equal(ssrf.isError, true);
	assert.equal(ssrf.payload.ok, false);

	const receivedHooks = [];
	let resolveHook = null;
	let hookPromise = new Promise((resolve) => {
		resolveHook = resolve;
	});
	const hookServer = createServer((req, res) => {
		let body = "";
		req.on("data", (chunk) => {
			body += chunk;
		});
		req.on("end", () => {
			const entry = {
				event: req.headers["x-amber-event"],
				key: req.headers["x-amber-idempotency-key"],
				body: JSON.parse(body),
			};
			receivedHooks.push(entry);
			res.writeHead(200, { "content-type": "application/json" });
			res.end(JSON.stringify({ ok: true }));
			if (resolveHook) {
				const fn = resolveHook;
				resolveHook = null;
				fn(entry);
			}
		});
	});
	await new Promise((resolve) => hookServer.listen(0, "127.0.0.1", resolve));
	const hookPort = hookServer.address().port;
	const callbackUrl = `http://127.0.0.1:${hookPort}/webhook`;

	try {
		const askStart = await callMcp("amber_start", {
			id: "e2e-mcp-webhook",
			callbackUrl,
			source: `
				await tool("checkpoint", { label: "pre-ask" });
				const decision = await tool("ask", { question: "Ship webhook bridge?", options: ["approve", "hold"] });
				return { decision };
			`,
		});
		assert.equal(askStart.isError, false);
		assert.equal(askStart.payload.outcome._tag, "Waiting");
		const hook = await Promise.race([
			hookPromise,
			sleep(5000).then(() => {
				throw new Error("timed out waiting for amber.waiting webhook");
			}),
		]);
		assert.equal(hook.event, "amber.waiting");
		assert.equal(hook.key, askStart.payload.pendingAsk.idempotencyKey);
		assert.equal(hook.body.idempotencyKey, askStart.payload.pendingAsk.idempotencyKey);
		assert.equal(hook.body.question, "Ship webhook bridge?");
		assert.deepEqual(hook.body.options, ["approve", "hold"]);
		assert.equal(hook.body.resumeMcpTool, "amber_answer");

		const resumed = await callMcp("amber_answer", {
			id: "e2e-mcp-webhook",
			answer: "approve",
			idempotencyKey: hook.body.idempotencyKey,
		});
		assert.equal(resumed.isError, false);
		assert.equal(resumed.payload.outcome._tag, "Finished");
		assert.deepEqual(JSON.parse(resumed.payload.outcome.result), { decision: "approve" });

		const dupRetry = await callMcp("amber_answer", {
			id: "e2e-mcp-webhook",
			answer: "approve",
			idempotencyKey: hook.body.idempotencyKey,
		});
		assert.equal(dupRetry.isError, false);
		assert.equal(dupRetry.payload.outcome._tag, "Finished");

		hookPromise = new Promise((resolve) => {
			resolveHook = resolve;
		});
		const alarmStart = await callMcp("amber_start", {
			id: "e2e-mcp-alarm-ask",
			callbackUrl,
			source: `
				let s = 0;
				for (let i = 0; i < 400_000; i++) s += i % 7;
				const ok = await tool("ask", { question: "post-alarm ok?" });
				return { s, ok };
			`,
		});
		assert.equal(alarmStart.isError, false);
		const alarmHook = await Promise.race([
			hookPromise,
			sleep(15000).then(() => {
				throw new Error("timed out waiting for post-alarm amber.waiting webhook");
			}),
		]);
		assert.equal(alarmHook.body.programId, "e2e-mcp-alarm-ask");
		assert.equal(alarmHook.body.question, "post-alarm ok?");

		const alarmResumed = await callMcp("amber_answer", {
			id: "e2e-mcp-alarm-ask",
			answer: true,
			idempotencyKey: alarmHook.body.idempotencyKey,
		});
		assert.equal(alarmResumed.isError, false);
		assert.equal(alarmResumed.payload.outcome._tag, "Finished");

		const waitProg = await callMcp("amber_start", {
			id: "e2e-mcp-wait-kill",
			callbackUrl,
			source: `await tool("wait", { ms: 60000 }); return { late: true };`,
		});
		assert.equal(waitProg.isError, false);
		assert.equal(waitProg.payload.outcome._tag, "Waiting");
		assert.equal(waitProg.payload.pendingAsk, null);
		await sleep(300);
		assert.equal(receivedHooks.length, 2, "timer wait must not fire amber.waiting webhook");

		const killedMcp = await callMcp("amber_kill", { id: "e2e-mcp-wait-kill" });
		assert.equal(killedMcp.isError, false);
		assert.equal(killedMcp.payload.ok, true);
		assert.equal(killedMcp.payload.killed, true);
		assert.equal(killedMcp.payload.outcome._tag, "Killed");
		assert.equal(killedMcp.payload.pendingAsk, null);

		const afterKill = await callMcp("amber_answer", { id: "e2e-mcp-wait-kill", answer: true });
		assert.equal(afterKill.isError, true);
		assert.equal(afterKill.payload.ok, false);
		console.log(`  -> /mcp webhook bridge passed (${receivedHooks.length} webhooks pushed, 0 polling loops, alarm-sliced ask verified, timer wait excluded, kill terminal)`);
	} finally {
		await new Promise((resolve) => hookServer.close(resolve));
	}

	console.log(`\nworkerd processes started: ${boots}`);
	console.log("e2e passed");
} catch (error) {
	console.error(error);
	process.exitCode = 1;
} finally {
	await down();
}
