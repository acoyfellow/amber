import { readFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { DurableScript, type HistoryEntry, type Outcome, type Plan } from "../../../src/index.ts";
import { fileStorage } from "./storage.ts";
import { scriptTools } from "./tools.ts";

type ModuleConstructor = new (bytes: Uint8Array) => WebAssembly.Module;

const Module = WebAssembly.Module as unknown as ModuleConstructor;

let engine: WebAssembly.Module | undefined;

const wasm = (): WebAssembly.Module => (engine ??= new Module(readFileSync(fileURLToPath(new URL("../../../engine/dq.wasm", import.meta.url)))));

export type Approval = "hold" | "allow";

export type Config = { readonly root: string; readonly cwd: string; readonly approval?: Approval; readonly budgetTicks?: number };

export type Report =
	| { readonly state: "finished"; readonly id: string; readonly result: unknown; readonly steps: ReadonlyArray<HistoryEntry> }
	| { readonly state: "failed"; readonly id: string; readonly error: string; readonly message: string; readonly line: number | null; readonly steps: ReadonlyArray<HistoryEntry> }
	| { readonly state: "needs_approval"; readonly id: string; readonly command: string; readonly cwd: string; readonly why: string; readonly line: number | null; readonly steps: ReadonlyArray<HistoryEntry> }
	| { readonly state: "needs_answer"; readonly id: string; readonly question: string; readonly options: ReadonlyArray<string>; readonly line: number | null; readonly steps: ReadonlyArray<HistoryEntry> };

const MAX_SLICES = 100_000;

const holdChanges = (plan: Plan) => (plan.tool === "change" ? { hold: "changes need approval" } : { allow: true as const });

const open = (config: Config, id: string): DurableScript =>
	new DurableScript({
		programId: id,
		storage: fileStorage(join(config.root, id)),
		wasm: wasm(),
		tools: scriptTools(config.cwd),
		budgetTicks: config.budgetTicks ?? 2000,
		sliceGapMs: 0,
		recoveryDelayMs: 0,
		gate: config.approval === "allow" ? undefined : holdChanges,
	});

const settle = async (script: DurableScript, first: Outcome): Promise<Outcome> => {
	let outcome = first;
	for (let slice = 0; outcome._tag === "Running" && slice < MAX_SLICES; slice++) outcome = await script.recover();
	return outcome;
};

type ChangeArgs = { readonly command?: string; readonly cwd?: string; readonly why?: string };

type AskArgs = { readonly question?: string; readonly options?: ReadonlyArray<string> };

const report = async (script: DurableScript, id: string, outcome: Outcome, cwd: string): Promise<Report> => {
	const inspected = await script.inspect();
	const steps = inspected._tag === "Some" ? inspected.value.history : [];
	if (outcome._tag === "Finished") return { state: "finished", id, result: outcome.result, steps };
	if (outcome._tag === "Failed") {
		const line = inspected._tag === "Some" ? inspected.value.line : null;
		return { state: "failed", id, error: outcome.error, message: outcome.message, line, steps };
	}
	if (outcome._tag === "Running") return { state: "failed", id, error: "TooLong", message: `still running after ${MAX_SLICES} slices`, line: null, steps };
	if (outcome.kind === "hold") {
		const args = (outcome.args ?? {}) as ChangeArgs;
		return { state: "needs_approval", id, command: args.command ?? "", cwd: args.cwd ?? cwd, why: args.why ?? "", line: outcome.line, steps };
	}
	const args = (outcome.args ?? {}) as AskArgs;
	return { state: "needs_answer", id, question: args.question ?? String(outcome.name), options: args.options ?? [], line: outcome.line, steps };
};

export const newId = (): string => `s-${new Date().toISOString().replace(/[-:T]/g, "").slice(0, 14)}-${crypto.randomUUID().slice(0, 6)}`;

export const start = async (config: Config, source: string, id = newId()): Promise<Report> => {
	const script = open(config, id);
	return report(script, id, await settle(script, await script.run(source)), config.cwd);
};

const tokenOf = (outcome: Outcome): string => {
	if (outcome._tag !== "Waiting") throw new Error(`script is not waiting: it is ${outcome._tag}`);
	return outcome.token;
};

export const respond = async (config: Config, id: string, answer: unknown): Promise<Report> => {
	const script = open(config, id);
	const token = tokenOf(await script.recover());
	return report(script, id, await settle(script, await script.answer(token, answer)), config.cwd);
};

export const approve = (config: Config, id: string): Promise<Report> => respond(config, id, true);

export const refuse = (config: Config, id: string, reason: string): Promise<Report> => respond(config, id, reason || "refused");

export const status = async (config: Config, id: string): Promise<Report> => {
	const script = open(config, id);
	return report(script, id, await script.recover(), config.cwd);
};
