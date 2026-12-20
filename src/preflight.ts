import { type Diagnostic, makeRequest, memoryFileSystem, parseReply, runTsc } from "@tsrs/wasm/core";
import { hasTopLevelReturn, wrapTrailingObject } from "./completion";

/**
 * Optional TypeScript preflight for agent-written scripts, powered by @tsrs/wasm (the Rust port of tsc 7 as WASM).
 *
 * It type-checks a script against `.d.ts` declarations for the host's `tool(...)` function before DurableScript
 * writes any state, so a script that calls an unknown tool or passes the wrong argument shape is rejected without a
 * checkpoint. It is a static check only: the runtime Schema decode in DurableScript still guards every call.
 */

export type PreflightIssue = {
	readonly code: number;
	readonly line: number | null;
	readonly column: number | null;
	readonly message: string;
};

export type PreflightResult =
	| { readonly ok: true; readonly ms: number }
	| { readonly ok: false; readonly ms: number; readonly issues: ReadonlyArray<PreflightIssue>; readonly message: string };

export type Preflight = (source: string) => PreflightResult | Promise<PreflightResult>;

export type ToolSignature = { readonly args: string; readonly result?: string };

export type TypecheckOptions = {
	/** A compiled tsrs.wasm module: `loadModule()` from "@tsrs/wasm" on Node, or a wasm module import on Workers. */
	readonly module: object;
	/** Ambient declarations for the script's globals, normally `declare function tool(...)` overloads. */
	readonly declarations: string;
	/** Run tsc in strict mode. Off by default: agent-written JavaScript rarely annotates catch variables or params. */
	readonly strict?: boolean;
	/** Standard libraries to check against. Defaults to ["es2022"]. */
	readonly lib?: ReadonlyArray<string>;
	readonly now?: () => number;
};

const SCRIPT = "/amber/script.ts";

const DECLARATIONS = "/amber/tools.d.ts";

/**
 * Builds the ambient `tool(...)` declaration from per-tool signatures. A keyed interface plus one generic signature
 * (rather than overloads) makes tsc report the exact bad property, e.g. "Type 'string' is not assignable to type
 * 'number'", and name the allowed tools when the name is unknown, which is useful feedback to hand back to a model.
 */
export const toolDeclarations = (tools: Readonly<Record<string, ToolSignature>>, preamble = ""): string => {
	const entries = Object.entries(tools).map(([name, { args, result }]) => `\t${JSON.stringify(name)}: { args: ${args}; result: ${result ?? "any"} };`);

	return [
		...(preamble === "" ? [] : [preamble]),
		"interface AmberTools {",
		...entries,
		"}",
		'declare function tool<Name extends keyof AmberTools>(name: Name, args: AmberTools[Name]["args"]): AmberTools[Name]["result"];',
		"",
	].join("\n");
};

/** The checked file: a module (so top-level `await` type-checks) whose line numbers match the script's. */
const checkedFile = (source: string): { readonly text: string; readonly lineOffset: number } =>
	hasTopLevelReturn(source)
		? { text: `async function __amberScript() {\n${source}\n}\nexport {};\n`, lineOffset: 1 }
		: { text: `${wrapTrailingObject(source)}\nexport {};\n`, lineOffset: 0 };

const issueOf = (diagnostic: Diagnostic, lineOffset: number): PreflightIssue => ({
	code: diagnostic.code,
	line: diagnostic.fileName === SCRIPT && diagnostic.startPosition !== undefined ? diagnostic.startPosition.line + 1 - lineOffset : null,
	column: diagnostic.fileName === SCRIPT && diagnostic.startPosition !== undefined ? diagnostic.startPosition.character + 1 : null,
	message: flatten(diagnostic),
});

const flatten = (diagnostic: Diagnostic): string => [diagnostic.text, ...(diagnostic.messageChain ?? []).map(flatten)].join(" ");

const describe = (issue: PreflightIssue): string => `${issue.line === null ? "" : `line ${issue.line}:${issue.column ?? 0} `}TS${issue.code}: ${issue.message}`;

/**
 * Creates a Preflight that type-checks scripts with tsrs. Each call runs one tsc invocation in a fresh instance of the
 * compiled module, entirely in memory; nothing touches the file system or the network.
 */
export const typecheckPreflight = (options: TypecheckOptions): Preflight => {
	const now = options.now ?? (() => performance.now());
	const lib = (options.lib ?? ["es2022"]).join(",");
	const args = [
		SCRIPT,
		DECLARATIONS,
		"--noEmit",
		"--strict",
		options.strict === true ? "true" : "false",
		"--target",
		"es2022",
		"--module",
		"esnext",
		"--lib",
		lib,
		"--types",
		"",
		"--skipLibCheck",
		"--skipDefaultLibCheck",
	];

	return (source) => {
		const started = now();
		const { text, lineOffset } = checkedFile(source);
		const host = memoryFileSystem({ [SCRIPT]: text, [DECLARATIONS]: options.declarations });
		const run = runTsc(options.module, makeRequest(args, { cwd: "/amber", json: true }), host);
		const diagnostics = run.reply.length === 0 ? [] : parseReply(run.reply);
		const errors = diagnostics.filter((diagnostic) => diagnostic.category === 1);
		const ms = now() - started;

		if (run.exitCode === 0 && errors.length === 0) return { ok: true, ms };

		const issues = errors.length > 0 ? errors.map((diagnostic) => issueOf(diagnostic, lineOffset)) : [{ code: 0, line: null, column: null, message: `tsrs exited with ${run.exitCode}` }];

		return { ok: false, ms, issues, message: issues.map(describe).join("\n") };
	};
};
