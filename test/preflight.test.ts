import { loadModule } from "@tsrs/wasm";
import { Option, Schema } from "effect";
import { describe, expect, test } from "vitest";
import { external, read, write } from "../src";
import { type PreflightResult, toolDeclarations, typecheckPreflight } from "../src/preflight";
import { scriptWith } from "./support";

// SAFETY: on Node, loadModule() returns the already compiled module synchronously (the Promise form is browser-only).
const module = (await loadModule()) as object;

const declarations = toolDeclarations({
	double: { args: "{ n: number }", result: "number" },
	list_issues: { args: "{}", result: "Array<{ id: number; title: string }>" },
	ask_human: { args: "{ question: string }", result: "boolean" },
	close_issue: { args: "{ id: number }", result: "void" },
});

const preflight = typecheckPreflight({ module, declarations });

const tools = {
	double: read(Schema.Struct({ n: Schema.Number }), ({ n }) => n * 2),
	list_issues: read(Schema.Struct({}), () => [{ id: 7, title: "flaky" }]),
	ask_human: external(Schema.Struct({ question: Schema.String })),
	close_issue: write(Schema.Struct({ id: Schema.Number }), () => undefined),
};

const check = async (source: string): Promise<PreflightResult> => preflight(source);

const README_SCRIPT = `const runId = Math.random().toString(36).slice(2, 8);
const closed = [];
for (const issue of tool("list_issues", {})) {
  if (tool("ask_human", { question: \`[\${runId}] close #\${issue.id}?\` })) {
    tool("close_issue", { id: issue.id });
    closed.push(issue.id);
  }
}
({ runId, closed })`;

describe("toolDeclarations", () => {
	test("emits a keyed AmberTools interface and one generic tool() signature", () => {
		expect(toolDeclarations({ a: { args: "{ x: string }" }, b: { args: "{}", result: "number" } })).toBe(
			[
				"interface AmberTools {",
				'\t"a": { args: { x: string }; result: any };',
				'\t"b": { args: {}; result: number };',
				"}",
				'declare function tool<Name extends keyof AmberTools>(name: Name, args: AmberTools[Name]["args"]): AmberTools[Name]["result"];',
				"",
			].join("\n"),
		);
	});
});

describe("typecheckPreflight accepts valid scripts", () => {
	test.each([
		["the README loop", README_SCRIPT],
		["read chain with trailing object", `const a = tool("double", { n: 2 }); const b = tool("double", { n: a }); ({ b })`],
		["a bare trailing object literal", `const a = tool("double", { n: 2 });\n{ a }`],
		["top-level await and async callbacks", `const xs = await Promise.all([1, 2].map(async (n) => tool("double", { n })));\n({ xs })`],
		["a top-level return", `const n = tool("double", { n: 1 });\nif (n > 1) return { big: n };\nreturn { n };`],
		["untyped catch variables", `let m = ""; try { tool("double", { n: 1 }); } catch (e) { m = e.name + ":" + e.message; } ({ m })`],
	])("%s", async (_name, source) => {
		const result = await check(source);

		expect(result).toMatchObject({ ok: true });
	});
});

describe("typecheckPreflight rejects type-invalid scripts", () => {
	test("wrong argument type, with the script's own line and column", async () => {
		const result = await check(`const a = tool("double", { n: 2 });\nconst b = tool("double", { n: "two" });\n({ a, b })`);

		expect(result.ok).toBe(false);
		if (result.ok) return;
		expect(result.issues).toHaveLength(1);
		expect(result.issues[0]).toMatchObject({ code: 2322, line: 2, column: 28 });
		expect(result.message).toContain("line 2:28 TS2322");
		expect(result.message).toContain("Type 'string' is not assignable to type 'number'.");
	});

	test("an unknown tool name", async () => {
		const result = await check(`tool("delete_repo", { id: 1 })`);

		expect(result.ok).toBe(false);
		if (result.ok) return;
		expect(result.issues[0]?.code).toBe(2345);
		expect(result.message).toContain("delete_repo");
	});

	test("a missing required argument", async () => {
		const result = await check(`tool("close_issue", {})`);

		expect(result).toMatchObject({ ok: false, issues: [{ code: 2741 }] });
	});

	test("misusing a tool result", async () => {
		const result = await check(`const issues = tool("list_issues", {});\nissues.forEach((issue) => issue.titel.toUpperCase());`);

		expect(result).toMatchObject({ ok: false, issues: [{ code: 2551, line: 2 }] });
	});

	test("a syntax error", async () => {
		const result = await check(`const x = tool("double", { n: 1 }`);

		expect(result.ok).toBe(false);
	});

	test("line numbers survive the top-level-return wrapper", async () => {
		const result = await check(`const n = tool("double", { n: 1 });\nreturn tool("double", { n: "x" });`);

		expect(result).toMatchObject({ ok: false, issues: [{ code: 2322, line: 2 }] });
	});

	test("strict mode is opt-in", async () => {
		const strict = typecheckPreflight({ module, declarations, strict: true });
		const source = `let m = ""; try { tool("double", { n: 1 }); } catch (e) { m = e.message; } ({ m })`;

		expect(await check(source)).toMatchObject({ ok: true });
		expect(await strict(source)).toMatchObject({ ok: false, issues: [{ code: 18046 }] });
	});
});

describe("DurableScript with a preflight", () => {
	test("a valid script runs as before", async () => {
		const { script } = scriptWith(tools, { preflight });
		const outcome = await script.run(`const a = tool("double", { n: 2 }); const b = tool("double", { n: a }); ({ b })`);

		expect(outcome).toEqual({ _tag: "Finished", result: { b: 8 } });
	});

	test("a valid script still pauses and checkpoints at an external tool", async () => {
		const { script, storage } = scriptWith(tools, { preflight });
		const outcome = await script.run(README_SCRIPT);

		expect(outcome).toMatchObject({ _tag: "Waiting", name: "ask_human" });
		expect([...storage.data.keys()].some((key) => key.startsWith("snap:"))).toBe(true);
	});

	test("a type-invalid script fails cleanly before any state, alarm or tool call", async () => {
		let closes = 0;
		const { script, storage } = scriptWith({ ...tools, close_issue: write(Schema.Struct({ id: Schema.Number }), () => void closes++) }, { preflight });
		const outcome = await script.run(`tool("close_issue", { id: "7" });\n({ done: true })`);

		expect(outcome).toMatchObject({ _tag: "Failed", error: "TypeCheckFailed" });
		if (outcome._tag !== "Failed") return;
		expect(outcome.message).toContain("line 1");
		expect(closes).toBe(0);
		expect(storage.data.size).toBe(0);
		expect(storage.alarm()).toBeUndefined();
		expect(Option.isNone(await script.status())).toBe(true);
	});

	test("without a preflight the same script reaches the runtime Schema check", async () => {
		const { script } = scriptWith(tools);
		const outcome = await script.run(`let n = ""; try { tool("close_issue", { id: "7" }); } catch (e) { n = e.name; } ({ n })`);

		expect(outcome).toEqual({ _tag: "Finished", result: { n: "InvalidArguments" } });
	});
});

describe("latency", () => {
	test("a check takes milliseconds", async () => {
		const samples: Array<number> = [];

		for (let index = 0; index < 20; index++) samples.push((await check(README_SCRIPT)).ms);

		samples.sort((a, b) => a - b);

		const median = samples[10] ?? Number.POSITIVE_INFINITY;
		const p95 = samples[18] ?? Number.POSITIVE_INFINITY;

		console.log(`tsrs preflight latency over 20 checks: min ${samples[0]?.toFixed(1)} ms, median ${median.toFixed(1)} ms, p95 ${p95.toFixed(1)} ms`);
		expect(median).toBeLessThan(250);
	});
});
