import { existsSync, readFileSync, unlinkSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { DurableScript, type HistoryEntry, type Outcome, type Plan } from "../../../src/index.ts";
import { fileStorage } from "./storage.ts";
import { DANGEROUS_COMMAND, scriptTools } from "./tools.ts";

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
	| { readonly state: "needs_answer"; readonly id: string; readonly question: string; readonly options: ReadonlyArray<string>; readonly line: number | null; readonly steps: ReadonlyArray<HistoryEntry> }
	| { readonly state: "sleeping"; readonly id: string; readonly wakeAt: number; readonly seconds: number; readonly note: string; readonly line: number | null; readonly steps: ReadonlyArray<HistoryEntry> };

const MAX_SLICES = 100_000;

type RunPlanArgs = { readonly command?: string; readonly cwd?: string; readonly why?: string; readonly confirm?: boolean };

const guardWrites = (plan: Plan) => {
	if (plan.tool === "change") return { hold: "explicit approval requested" };
	if (plan.tool === "run") {
		const args = (plan.args ?? {}) as RunPlanArgs;
		if (args.confirm === true) return { hold: args.why ?? "confirmation requested" };
		if (typeof args.command === "string" && DANGEROUS_COMMAND.test(args.command)) {
			return { hold: "destructive command guard tripped" };
		}
	}
	return { allow: true as const };
};

const open = (config: Config, id: string): DurableScript =>
	new DurableScript({
		programId: id,
		storage: fileStorage(join(config.root, id)),
		wasm: wasm(),
		tools: scriptTools(config.cwd),
		budgetTicks: config.budgetTicks ?? 2000,
		sliceGapMs: 0,
		recoveryDelayMs: 0,
		gate: config.approval === "allow" ? undefined : guardWrites,
	});

const settle = async (script: DurableScript, first: Outcome): Promise<Outcome> => {
	let outcome = first;
	for (let slice = 0; outcome._tag === "Running" && slice < MAX_SLICES; slice++) outcome = await script.recover();
	return outcome;
};

type AskArgs = { readonly question?: string; readonly options?: ReadonlyArray<string> };

type WaitArgs = { readonly seconds?: number; readonly note?: string };

const wakeFile = (config: Config, id: string): string => join(config.root, id, "wake.json");

const readWake = (config: Config, id: string, token: string, seconds: number): number => {
	const path = wakeFile(config, id);
	if (existsSync(path)) {
		try {
			const saved = JSON.parse(readFileSync(path, "utf8")) as { token?: string; wakeAt?: number };
			if (saved.token === token && typeof saved.wakeAt === "number") return saved.wakeAt;
		} catch {}
	}
	const wakeAt = Date.now() + Math.max(0, Math.round(seconds * 1000));
	writeFileSync(path, JSON.stringify({ token, wakeAt }));
	return wakeAt;
};

const clearWake = (config: Config, id: string): void => {
	const path = wakeFile(config, id);
	if (existsSync(path)) unlinkSync(path);
};

const report = async (config: Config, script: DurableScript, id: string, outcome: Outcome): Promise<Report> => {
	const inspected = await script.inspect();
	const steps = inspected._tag === "Some" ? inspected.value.history : [];
	if (outcome._tag === "Finished") {
		clearWake(config, id);
		return { state: "finished", id, result: outcome.result, steps };
	}
	if (outcome._tag === "Failed") {
		clearWake(config, id);
		const line = inspected._tag === "Some" ? inspected.value.line : null;
		return { state: "failed", id, error: outcome.error, message: outcome.message, line, steps };
	}
	if (outcome._tag === "Running") return { state: "failed", id, error: "TooLong", message: `still running after ${MAX_SLICES} slices`, line: null, steps };
	if (outcome.kind === "hold") {
		const args = (outcome.args ?? {}) as RunPlanArgs;
		return { state: "needs_approval", id, command: args.command ?? "", cwd: args.cwd ?? config.cwd, why: args.why ?? "", line: outcome.line, steps };
	}
	if (outcome.name === "wait") {
		const args = (outcome.args ?? {}) as WaitArgs;
		const seconds = typeof args.seconds === "number" ? args.seconds : 0;
		const wakeAt = readWake(config, id, outcome.token, seconds);
		return { state: "sleeping", id, wakeAt, seconds, note: args.note ?? `waiting ${seconds}s`, line: outcome.line, steps };
	}
	const args = (outcome.args ?? {}) as AskArgs;
	return { state: "needs_answer", id, question: args.question ?? String(outcome.name), options: args.options ?? [], line: outcome.line, steps };
};

export const newId = (): string => `s-${new Date().toISOString().replace(/[-:T]/g, "").slice(0, 14)}-${crypto.randomUUID().slice(0, 6)}`;

export const start = async (config: Config, source: string, id = newId()): Promise<Report> => {
	const script = open(config, id);
	return report(config, script, id, await settle(script, await script.run(source)));
};

const tokenOf = (outcome: Outcome): string => {
	if (outcome._tag !== "Waiting") throw new Error(`script is not waiting: it is ${outcome._tag}`);
	return outcome.token;
};

export const respond = async (config: Config, id: string, answer: unknown): Promise<Report> => {
	const script = open(config, id);
	const token = tokenOf(await script.recover());
	clearWake(config, id);
	return report(config, script, id, await settle(script, await script.answer(token, answer)));
};

export const approve = (config: Config, id: string): Promise<Report> => respond(config, id, true);

export const refuse = (config: Config, id: string, reason: string): Promise<Report> => respond(config, id, reason || "refused");

export const wake = (config: Config, id: string): Promise<Report> => respond(config, id, { wokeAt: Date.now() });

export const resume = async (config: Config, id: string): Promise<Report> => {
	const current = await status(config, id);
	if (current.state === "sleeping") return wake(config, id);
	return current;
};

export const status = async (config: Config, id: string): Promise<Report> => {
	const script = open(config, id);
	return report(config, script, id, await settle(script, await script.recover()));
};
