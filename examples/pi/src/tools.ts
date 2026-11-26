import { execFile } from "node:child_process";
import { readFile } from "node:fs/promises";
import { resolve } from "node:path";
import { promisify } from "node:util";
import { Schema } from "effect";
import { external, read, type Tools, write } from "../../../src/index.ts";

const run = promisify(execFile);

export const ShellArgs = Schema.Struct({ command: Schema.String, cwd: Schema.optional(Schema.String) });

export type ShellResult = { readonly code: number; readonly stdout: string; readonly stderr: string };

const LIMIT = 20_000;

const clip = (text: string): string => (text.length > LIMIT ? `${text.slice(0, LIMIT)}\n[... ${text.length - LIMIT} more characters]` : text);

export const shell = async (command: string, cwd: string): Promise<ShellResult> => {
	try {
		const { stdout, stderr } = await run("/bin/bash", ["-c", command], { cwd, maxBuffer: 64 * 1024 * 1024, timeout: 600_000 });
		return { code: 0, stdout: clip(stdout), stderr: clip(stderr) };
	} catch (error) {
		const failed = error as { code?: number; stdout?: string; stderr?: string; message: string };
		return { code: typeof failed.code === "number" ? failed.code : 1, stdout: clip(failed.stdout ?? ""), stderr: clip(failed.stderr ?? failed.message) };
	}
};

export const TOOL_GUIDE = `Tools inside the script (async/await, Promise.all, map/forEach/filter, top-level return, and bare trailing objects all work):
- tool("sh", { command, cwd? }): run a read-only shell command now. Returns { code, stdout, stderr }. Use it to look, never to change things.
- tool("change", { command, cwd?, why }): run a shell command that changes something (commit, push, deploy, delete, write). The script pauses for approval first. If approved it runs and returns { code, stdout, stderr }. If refused it throws an Error named Denied.
- tool("ask", { question, options? }): pause and ask the user. Returns their answer as text.
- tool("read_file", { path }): returns the file's text.
Return a value or end with an expression for the script's result.`;

export const scriptTools = (cwd: string): Tools => ({
	sh: read(ShellArgs, ({ command, cwd: at }) => shell(command, resolve(cwd, at ?? "."))),
	change: write(Schema.Struct({ command: Schema.String, cwd: Schema.optional(Schema.String), why: Schema.String }), ({ command, cwd: at }) => shell(command, resolve(cwd, at ?? "."))),
	ask: external(Schema.Struct({ question: Schema.String, options: Schema.optional(Schema.Array(Schema.String)) })),
	read_file: read(Schema.Struct({ path: Schema.String }), async ({ path }) => readFile(resolve(cwd, path), "utf8")),
});
