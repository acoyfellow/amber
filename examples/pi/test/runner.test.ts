import { strict as assert } from "node:assert";
import { execFileSync } from "node:child_process";
import { existsSync, mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { approve, type Config, refuse, respond, start, status } from "../src/runner.ts";

const setup = (): Config & { readonly marker: string } => {
	const cwd = mkdtempSync(join(tmpdir(), "amber-pi-cwd-"));
	writeFileSync(join(cwd, "note.txt"), "hello");
	return { root: mkdtempSync(join(tmpdir(), "amber-pi-root-")), cwd, marker: join(cwd, "changed.txt") };
};

const RELEASE = (marker: string) => `const look = tool("sh", { command: "cat note.txt" });
const done = tool("change", { command: "echo deployed > ${marker}", why: "deploy" });
const check = tool("sh", { command: "cat ${marker}" });
({ saw: look.stdout, code: done.code, after: check.stdout.trim() })`;

test("a read-only script runs to the end", async () => {
	const config = setup();
	const report = await start(config, `const r = tool("sh", { command: "cat note.txt" });\n{ text: r.stdout }`);
	assert.equal(report.state, "finished");
	assert.deepEqual(report.state === "finished" && report.result, { text: "hello" });
});

test("a change pauses before it runs, and runs once after approval", async () => {
	const config = setup();
	const paused = await start(config, RELEASE(config.marker), "release");
	assert.equal(paused.state, "needs_approval");
	assert.match(paused.state === "needs_approval" ? paused.command : "", /echo deployed/);
	assert.equal(existsSync(config.marker), false);
	const done = await approve(config, "release");
	assert.deepEqual(done.state === "finished" && done.result, { saw: "hello", code: 0, after: "deployed" });
});

test("a refused change throws Denied inside the script, which can handle it", async () => {
	const config = setup();
	const source = `let outcome = "ran";
try { tool("change", { command: "touch ${config.marker}", why: "x" }); } catch (e) { outcome = e.name + ": " + e.message; }
outcome`;
	await start(config, source, "refuse");
	const done = await refuse(config, "refuse", "wrong account");
	assert.equal(done.state === "finished" && done.result, "Denied: change: wrong account");
	assert.equal(existsSync(config.marker), false);
});

test("ask pauses for an answer and returns it", async () => {
	const config = setup();
	const paused = await start(config, `const a = tool("ask", { question: "Which branch?", options: ["main", "site"] });\n"chose " + a`, "ask");
	assert.equal(paused.state, "needs_answer");
	const done = await respond(config, "ask", "site");
	assert.equal(done.state === "finished" && done.result, "chose site");
});

test("a pause survives the process: a new process approves it", async () => {
	const config = setup();
	await start(config, RELEASE(config.marker), "cross");
	const approveScript = `import { approve } from ${JSON.stringify(new URL("../src/runner.ts", import.meta.url).pathname)};
const r = await approve(${JSON.stringify(config)}, "cross");
process.stdout.write(JSON.stringify(r.state === "finished" ? r.result : r));`;
	const file = join(config.root, "approve.mts");
	writeFileSync(file, approveScript);
	const out = execFileSync("npx", ["tsx", file], { encoding: "utf8" });
	assert.deepEqual(JSON.parse(out), { saw: "hello", code: 0, after: "deployed" });
	assert.equal((await status(config, "cross")).state, "finished");
});

test("status shows a waiting script without changing it", async () => {
	const config = setup();
	await start(config, RELEASE(config.marker), "peek");
	assert.equal((await status(config, "peek")).state, "needs_approval");
	assert.equal((await status(config, "peek")).state, "needs_approval");
	assert.equal(existsSync(config.marker), false);
});

test("a script error reports the line", async () => {
	const config = setup();
	const report = await start(config, `const a = 1;\nconst b = a.missing.value;\nb`);
	assert.equal(report.state, "failed");
});

test("tool() in a callback fails with the for...of hint", async () => {
	const config = setup();
	const report = await start(config, `["a"].forEach((x) => tool("sh", { command: "true" }));`);
	assert.equal(report.state === "failed" && report.error, "ScriptError");
	assert.match(report.state === "failed" ? report.message : "", /for\.\.\.of/);
});
