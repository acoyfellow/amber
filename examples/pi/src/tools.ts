import { execFile } from "node:child_process";
import { readFile } from "node:fs/promises";
import { resolve } from "node:path";
import { promisify } from "node:util";
import { Schema } from "effect";
import { external, read, type Tools, write } from "../../../src/index.ts";

const exec = promisify(execFile);

export const ShellArgs = Schema.Struct({ command: Schema.String, cwd: Schema.optional(Schema.String) });

export const RunArgs = Schema.Struct({
	command: Schema.String,
	cwd: Schema.optional(Schema.String),
	why: Schema.optional(Schema.String),
	confirm: Schema.optional(Schema.Boolean),
});

export type ShellResult = { readonly code: number; readonly stdout: string; readonly stderr: string };

const LIMIT = 20_000;

const clip = (text: string): string => (text.length > LIMIT ? `${text.slice(0, LIMIT)}\n[... ${text.length - LIMIT} more characters]` : text);

export const shell = async (command: string, cwd: string): Promise<ShellResult> => {
	try {
		const { stdout, stderr } = await exec("/bin/bash", ["-c", command], { cwd, maxBuffer: 64 * 1024 * 1024, timeout: 600_000 });
		return { code: 0, stdout: clip(stdout), stderr: clip(stderr) };
	} catch (error) {
		const failed = error as { code?: number; stdout?: string; stderr?: string; message: string };
		return { code: typeof failed.code === "number" ? failed.code : 1, stdout: clip(failed.stdout ?? ""), stderr: clip(failed.stderr ?? failed.message) };
	}
};

export const DANGEROUS_COMMAND = /\b(rm\s+-[a-zA-Z]*r[a-zA-Z]*f|rm\s+-[a-zA-Z]*f[a-zA-Z]*r|git\s+push\s+[^\n]*(--force|-f\b)|git\s+reset\s+--hard|wrangler\s+delete|DROP\s+TABLE|TRUNCATE\s+TABLE)\b/i;

export const TOOL_GUIDE = `Tools inside the script (async/await, Promise.all, map/forEach/filter, top-level return, and bare trailing objects all work):
- tool("sh", { command, cwd? }): run a read-only shell command now. Returns { code, stdout, stderr }.
- tool("run", { command, cwd?, why?, confirm? }): run a checkpointed shell command. Saves state to disk first and runs immediately with NO popup unless confirm: true or a destructive guard trips (rm -rf, git push --force, git reset --hard, wrangler delete).
- tool("change", { command, cwd?, why }): run a shell command that always pauses for explicit user approval first. If refused, throws Denied.
- tool("ask", { question, options? }): pause and ask the user a real decision (not a rubber-stamp Y/n). Returns their answer as text.
- tool("wait", { seconds, note? }): freeze the script to disk and sleep without blocking Pi. Wakes automatically when the timer fires (or via /amber resume <id> even after closing Pi). Returns { wokeAt }.
- tool("checkpoint", { label, data? }): save progress to disk silently so long loops survive crashes or Ctrl-C.
- tool("read_file", { path }): returns the file's text.
Return a value or end with an expression for the script's result.`;

export const scriptTools = (cwd: string): Tools => ({
	sh: read(ShellArgs, ({ command, cwd: at }) => shell(command, resolve(cwd, at ?? "."))),
	run: write(RunArgs, ({ command, cwd: at }) => shell(command, resolve(cwd, at ?? "."))),
	change: write(Schema.Struct({ command: Schema.String, cwd: Schema.optional(Schema.String), why: Schema.String }), ({ command, cwd: at }) => shell(command, resolve(cwd, at ?? "."))),
	ask: external(Schema.Struct({ question: Schema.String, options: Schema.optional(Schema.Array(Schema.String)) })),
	wait: external(Schema.Struct({ seconds: Schema.Number, note: Schema.optional(Schema.String) })),
	checkpoint: write(Schema.Struct({ label: Schema.String, data: Schema.optional(Schema.Unknown) }), ({ label }) => ({ saved: label, at: Date.now() })),
	read_file: read(Schema.Struct({ path: Schema.String }), async ({ path }) => readFile(resolve(cwd, path), "utf8")),
});
