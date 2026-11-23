import { Schema } from "effect";
import { describe, expect, test } from "vitest";
import { read } from "../src";
import { wrapTrailingObject } from "../src/completion";
import { scriptWith } from "./support";

const finish = async (source: string) => {
	const { script } = scriptWith({ n: read(Schema.Unknown, () => 7) });
	return script.run(source);
};

describe("a bare object on the last line is the result", () => {
	test.each([
		["one key", `const n = tool("n", {});\n{ closed: [n] }`, { closed: [7] }],
		["two keys", `const n = tool("n", {});\n{ closed: [n], count: 1 }`, { closed: [7], count: 1 }],
		["shorthand", `const closed = [tool("n", {})];\nconst count = 1;\n{ closed, count }`, { closed: [7], count: 1 }],
		["trailing semicolon", `const n = tool("n", {});\n{ closed: [n], count: 1 };`, { closed: [7], count: 1 }],
		["spread and quoted key", `const base = { a: 1 };\n{ ...base, "b-c": 2 }`, { a: 1, "b-c": 2 }],
		["nested values", `const n = 2;\n{ list: [1, { x: n }], text: "a, b; c" }`, { list: [1, { x: 2 }], text: "a, b; c" }],
		["trailing comma", `const n = 1;\n{\n  n,\n  m: 2,\n}`, { n: 1, m: 2 }],
	])("%s", async (_name, source, result) => {
		expect(await finish(source)).toEqual({ _tag: "Finished", result });
	});
});

describe("code that is not a trailing object is left alone", () => {
	test.each([
		["already wrapped", `({ a: 1 })`],
		["a variable", `const r = { a: 1 };\nr`],
		["an if block", `let x = 0;\nif (true) { x = 1 }`],
		["an else block", `let x = 0;\nif (false) { x = 1 } else { x = 2 }`],
		["a for loop", `let x = 0;\nfor (const i of [1]) { x += i }`],
		["a function body", `function f() { return 1 }`],
		["a block with statements", `{ const a = 1; a }`],
		["an assignment", `let r;\nr = { a: 1 }`],
		["a label", `{ outer: for (;;) break outer }`],
		["a string that ends in a brace", `const s = "{ a: 1 }";\ns`],
		["a comment that ends in a brace", `const s = 1;\ns ${"/".repeat(2)} { a: 1 }`],
	])("%s", (_name, source) => {
		expect(wrapTrailingObject(source)).toBe(source);
	});

	test("an if block still runs as a block", async () => {
		expect(await finish(`let x = 0;\nif (true) { x = 5 }\nx`)).toEqual({ _tag: "Finished", result: 5 });
	});
});
