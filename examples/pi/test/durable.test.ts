import assert from "node:assert/strict";
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";
import { approve, resume, start, status, wake } from "../src/runner.ts";

const setup = () => {
	const dir = mkdtempSync(join(tmpdir(), "amber-pi-durable-"));
	return { root: join(dir, "scripts"), cwd: dir };
};

test("tool('run') runs normal commands silently without pausing", async () => {
	const config = setup();
	const report = await start(
		config,
		`const r = await tool("run", { command: "echo ok > out.txt && cat out.txt", why: "write output" });
await tool("checkpoint", { label: "wrote" });
return { out: r.stdout.trim() };`,
		"silent-run",
	);
	assert.equal(report.state, "finished");
	assert.deepEqual(report.result, { out: "ok" });
});

test("tool('run') automatically pauses when a destructive guard trips", async () => {
	const config = setup();
	const paused = await start(
		config,
		`const r = await tool("run", { command: "git push --force origin main", why: "force push" });
return { code: r.code };`,
		"guarded-run",
	);
	assert.equal(paused.state, "needs_approval");
	assert.match(paused.command, /git push --force/);
});

test("tool('wait') sleeps on disk and resumes on the next line", async () => {
	const config = setup();
	const sleeping = await start(
		config,
		`const before = 40;
await tool("wait", { seconds: 60, note: "staging soak" });
return { total: before + 2 };`,
		"soak-wait",
	);
	assert.equal(sleeping.state, "sleeping");
	assert.equal(sleeping.note, "staging soak");
	const peeked = await status(config, "soak-wait");
	assert.equal(peeked.state, "sleeping");
	const done = await wake(config, "soak-wait");
	assert.equal(done.state, "finished");
	assert.deepEqual(done.result, { total: 42 });
});

test("resume() wakes a sleeping script and keeps approve() working for explicit confirm: true", async () => {
	const config = setup();
	const paused = await start(
		config,
		`const r = await tool("run", { command: "echo hi", confirm: true, why: "explicit check" });
await tool("wait", { seconds: 5, note: "brief pause" });
return r.stdout.trim();`,
		"confirm-then-wait",
	);
	assert.equal(paused.state, "needs_approval");
	const sleeping = await approve(config, "confirm-then-wait");
	assert.equal(sleeping.state, "sleeping");
	const done = await resume(config, "confirm-then-wait");
	assert.equal(done.state, "finished");
	assert.equal(done.result, "hi");
});
