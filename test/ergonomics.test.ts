import { Option, Schema } from "effect";
import { describe, expect, test } from "vitest";
import { DurableScript, external, read } from "../src";
import { prepareSource, stripAsyncAwait } from "../src/completion";
import { scriptWith, wasm } from "./support";

const finish = async (source: string) => {
	const { script } = scriptWith({ n: read(Schema.Unknown, () => 7) });

	return script.run(source);
};

describe("async, await, and top-level return", () => {
	test("top-level await works with tools", async () => {
		expect(await finish(`const x = await tool("n", {});\n{ x }`)).toEqual({ _tag: "Finished", result: { x: 7 } });
	});

	test("async functions, async arrows, and Promise.all work with pausing tools", async () => {
		const { script } = scriptWith({ ask: external(Schema.Struct({ id: Schema.Number })) });
		const first = await script.run(`
async function load(id) {
  return await tool("ask", { id });
}
const results = await Promise.all([1, 2].map(async (id) => await load(id)));
return { results };
`);
		expect(first._tag).toBe("Waiting");
		const second = first._tag === "Waiting" ? await script.answer(first.token, "one") : first;
		expect(second._tag).toBe("Waiting");
		const done = second._tag === "Waiting" ? await script.answer(second.token, "two") : second;
		expect(done).toEqual({ _tag: "Finished", result: { results: ["one", "two"] } });
	});

	test("template interpolation with await works", async () => {
		expect(await finish("const s = `n=${await tool(\"n\", {})}`;\n{ s }")).toEqual({ _tag: "Finished", result: { s: "n=7" } });
	});

	test("top-level return preserves line numbers in inspect()", async () => {
		const { script } = scriptWith({ ask: external(Schema.Unknown) });
		await script.run(`const a = 1;\nconst b = await tool("ask", {});\nreturn { a, b };`);
		const seen = Option.getOrThrow(await script.inspect());
		expect(seen.line).toBe(2);
	});

	test("leaves property names, strings, and method shorthands intact", async () => {
		expect(stripAsyncAwait(`const o = { async: true, await: 1 }; o.async && o.await`)).toBe(`const o = { async: true, await: 1 }; o.async && o.await`);
		expect(stripAsyncAwait(`const s = "await async"; s`)).toBe(`const s = "await async"; s`);
		expect(prepareSource(`const o = { f() { return 1; } };\no.f()`)).toBe(`const o = { f() { return 1; } };\no.f()`);
		expect(await finish(`const o = { async: true, await: 2, f() { return 3; } };\n{ a: o.async, b: o.await, c: o.f() }`)).toEqual({
			_tag: "Finished",
			result: { a: true, b: 2, c: 3 },
		});
	});
});

describe("tool() inside array callbacks", () => {
	test("pauses and resumes across reborn instances inside filter, map, forEach, and reduce", async () => {
		const tools = {
			ask: external(Schema.Struct({ id: Schema.Number })),
			keep: read(Schema.Struct({ id: Schema.Number }), ({ id }) => id !== 2),
		};
		const { script, storage } = scriptWith(tools);
		const first = await script.run(`
const kept = [1, 2, 3].filter((id) => tool("keep", { id }));
const mapped = kept.map((id) => tool("ask", { id }));
const seen = [];
mapped.forEach((v) => seen.push(v));
const total = seen.reduce((a, b) => a + b, 0);
({ mapped, total })
`);
		expect(first).toMatchObject({ _tag: "Waiting", args: { id: 1 } });
		const reborn1 = new DurableScript({ programId: "p1", storage, tools, wasm });
		const second = first._tag === "Waiting" ? await reborn1.answer(first.token, 10) : first;
		expect(second).toMatchObject({ _tag: "Waiting", args: { id: 3 } });
		const reborn2 = new DurableScript({ programId: "p1", storage, tools, wasm });
		const done = second._tag === "Waiting" ? await reborn2.answer(second.token, 30) : second;
		expect(done).toEqual({ _tag: "Finished", result: { mapped: [10, 30], total: 40 } });
	});

	test("still throws NotPausable inside a native callback like sort", async () => {
		const { script } = scriptWith({ ask: external(Schema.Unknown) });
		const outcome = await script.run(`let m = ""; try { [2, 1].sort(() => tool("ask", {})); } catch (e) { m = e.name + ": " + e.message; } ({ m })`);

		expect(outcome).toMatchObject({ _tag: "Finished", result: { m: expect.stringMatching(/^NotPausable: tool\("ask"\) was called inside a native callback/) } });
	});
});
