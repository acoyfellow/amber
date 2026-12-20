// Measures the @tsrs/wasm preflight on its own: `npx tsx scripts/bench-preflight.ts`.
import { loadModule } from "@tsrs/wasm";
import { toolDeclarations, typecheckPreflight } from "../src/preflight";

const started = performance.now();

// SAFETY: on Node, loadModule() returns the compiled module synchronously.
const module = (await loadModule()) as object;

const loadMs = performance.now() - started;

const preflight = typecheckPreflight({
	module,
	declarations: toolDeclarations({
		list_issues: { args: "{}", result: "Array<{ id: number; title: string }>" },
		ask_human: { args: "{ question: string }", result: "boolean" },
		close_issue: { args: "{ id: number }", result: "void" },
	}),
});

const valid = `const closed = [];
for (const issue of tool("list_issues", {})) {
  if (tool("ask_human", { question: "close #" + issue.id + "?" })) { tool("close_issue", { id: issue.id }); closed.push(issue.id); }
}
({ closed })`;

const invalid = valid.replace("{ id: issue.id }", "{ id: issue.title }");

const sample = async (source: string, runs: number): Promise<{ readonly ok: boolean; readonly ms: Array<number> }> => {
	const ms: Array<number> = [];
	let ok = true;

	for (let index = 0; index < runs; index++) {
		const result = await preflight(source);

		ok = result.ok;
		ms.push(result.ms);
	}

	return { ok, ms: ms.sort((a, b) => a - b) };
};

const stats = (ms: Array<number>): string => `min ${ms[0]?.toFixed(1)} ms, median ${ms[Math.floor(ms.length / 2)]?.toFixed(1)} ms, p95 ${ms[Math.floor(ms.length * 0.95)]?.toFixed(1)} ms`;

const first = await preflight(valid);

const good = await sample(valid, 50);

const bad = await sample(invalid, 50);

console.log(`module load ${loadMs.toFixed(1)} ms; first check ${first.ms.toFixed(1)} ms`);

console.log(`valid   (ok=${good.ok}) x50: ${stats(good.ms)}`);

console.log(`invalid (ok=${bad.ok}) x50: ${stats(bad.ms)}`);
