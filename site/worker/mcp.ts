import { Effect, Option, Result, Schema } from "effect";
import { AnswerOutcomeJson, AnswerText, ProgramId, SnapshotJson, Source } from "../shared/protocol";
import type { Program } from "./program";

export interface AmberMcpEnv {
	readonly PROGRAM: DurableObjectNamespace<Program>;
}

const decodeSnapshot = Schema.decodeEffect(SnapshotJson);
const decodeAnswer = Schema.decodeEffect(AnswerOutcomeJson);
const decodeId = Schema.decodeUnknownOption(ProgramId);
const decodeSource = Schema.decodeUnknownOption(Source);
const decodeAnswerText = Schema.decodeUnknownOption(AnswerText);

const CORS_HEADERS: Record<string, string> = {
	"access-control-allow-origin": "*",
	"access-control-allow-methods": "POST, OPTIONS",
	"access-control-allow-headers": "content-type, accept, mcp-session-id, authorization",
};

const mcpJson = (body: unknown, status = 200): Response =>
	new Response(JSON.stringify(body), {
		status,
		headers: {
			...CORS_HEADERS,
			"content-type": "application/json; charset=utf-8",
		},
	});

const MCP_TOOLS = [
	{
		name: "amber_start",
		description: "Start or replace a durable checkpointed Amber JavaScript program inside a Cloudflare Durable Object.",
		inputSchema: {
			type: "object",
			properties: {
				id: {
					type: "string",
					description: "Program slug (lowercase letters, digits, dashes, e.g. 'deploy-check').",
				},
				source: {
					type: "string",
					description: "Amber JavaScript source (1..8000 chars). Supports tool('wait', ...), tool('ask', ...), tool('checkpoint', ...), and return values.",
				},
			},
			required: ["id", "source"],
		},
	},
	{
		name: "amber_snapshot",
		description: "Read the current durable snapshot, checkpoints, pending question/approval, and output of an Amber program.",
		inputSchema: {
			type: "object",
			properties: {
				id: {
					type: "string",
					description: "Program slug.",
				},
			},
			required: ["id"],
		},
	},
	{
		name: "amber_answer",
		description: "Deliver a JSON answer or approval decision to a paused Amber program and resume execution.",
		inputSchema: {
			type: "object",
			properties: {
				id: {
					type: "string",
					description: "Program slug.",
				},
				answer: {
					description: "JSON value or JSON-encoded string answering the paused ask/approval prompt.",
				},
			},
			required: ["id", "answer"],
		},
	},
	{
		name: "amber_kill",
		description: "Cancel a running or sleeping Amber program and record its termination.",
		inputSchema: {
			type: "object",
			properties: {
				id: {
					type: "string",
					description: "Program slug.",
				},
			},
			required: ["id"],
		},
	},
] as const;

type RpcRequest = {
	readonly id?: string | number | null;
	readonly method?: string;
	readonly params?: Record<string, unknown>;
};

const toolResult = (id: string | number | null, payload: unknown, isError = false): Response =>
	mcpJson({
		jsonrpc: "2.0",
		id,
		result: {
			content: [{ type: "text", text: typeof payload === "string" ? payload : JSON.stringify(payload, null, 2) }],
			...(isError ? { isError: true } : {}),
		},
	});

export async function handleAmberMcp(request: Request, env: AmberMcpEnv): Promise<Response> {
	if (request.method === "OPTIONS") {
		return new Response(null, { status: 204, headers: CORS_HEADERS });
	}
	if (request.method === "GET") {
		if ((request.headers.get("accept") ?? "").includes("text/event-stream")) {
			return new Response(null, {
				status: 405,
				headers: { ...CORS_HEADERS, allow: "GET, POST, OPTIONS" },
			});
		}
		return mcpJson({
			name: "amber",
			version: "0.1.0",
			protocolVersion: "2025-03-26",
			transport: "streamable-http",
			endpoint: "/mcp",
			tools: MCP_TOOLS.map((t) => t.name),
		});
	}
	if (request.method !== "POST") {
		return new Response(null, {
			status: 405,
			headers: { ...CORS_HEADERS, allow: "GET, POST, OPTIONS" },
		});
	}

	let rpc: RpcRequest;
	try {
		rpc = (await request.json()) as RpcRequest;
	} catch {
		return mcpJson({ jsonrpc: "2.0", id: null, error: { code: -32700, message: "Parse error" } }, 400);
	}

	const id = rpc.id ?? null;
	const method = typeof rpc.method === "string" ? rpc.method : "";

	if (method === "initialize") {
		return mcpJson({
			jsonrpc: "2.0",
			id,
			result: {
				protocolVersion: "2025-03-26",
				capabilities: { tools: {} },
				serverInfo: { name: "amber", version: "0.1.0" },
			},
		});
	}
	if (method.startsWith("notifications/")) {
		return new Response(null, { status: 202, headers: CORS_HEADERS });
	}
	if (method === "ping") {
		return mcpJson({ jsonrpc: "2.0", id, result: {} });
	}
	if (method === "resources/list") {
		return mcpJson({ jsonrpc: "2.0", id, result: { resources: [] } });
	}
	if (method === "prompts/list") {
		return mcpJson({ jsonrpc: "2.0", id, result: { prompts: [] } });
	}
	if (method === "tools/list") {
		return mcpJson({ jsonrpc: "2.0", id, result: { tools: MCP_TOOLS } });
	}
	if (method !== "tools/call") {
		return mcpJson({ jsonrpc: "2.0", id, error: { code: -32601, message: `Unknown method: ${method}` } }, 400);
	}

	const name = typeof rpc.params?.name === "string" ? rpc.params.name : "";
	const args = (rpc.params?.arguments ?? {}) as Record<string, unknown>;
	const rawId = typeof args.id === "string" ? args.id.trim() : "";
	const programId = decodeId(rawId);

	if (Option.isNone(programId)) {
		return toolResult(id, { ok: false, error: "bad program id: use lowercase letters, digits and dashes" }, true);
	}

	const stub = env.PROGRAM.getByName(programId.value);

	try {
		if (name === "amber_snapshot") {
			const raw = await stub.snapshot(programId.value);
			const parsed = await Effect.runPromise(decodeSnapshot(raw));
			return toolResult(id, parsed);
		}
		if (name === "amber_start") {
			const rawSource = typeof args.source === "string" ? args.source : "";
			const source = decodeSource(rawSource);
			if (Option.isNone(source)) {
				return toolResult(id, { ok: false, error: "source must be 1 to 8000 characters" }, true);
			}
			const raw = await stub.start(programId.value, source.value);
			const parsed = await Effect.runPromise(decodeSnapshot(raw));
			return toolResult(id, parsed);
		}
		if (name === "amber_answer") {
			const rawAnswer = typeof args.answer === "string" ? args.answer : JSON.stringify(args.answer ?? null);
			const answer = decodeAnswerText(rawAnswer);
			if (Option.isNone(answer)) {
				return toolResult(id, { ok: false, error: "answer must be 1 to 16000 characters of JSON" }, true);
			}
			const outcome = await Effect.runPromise(decodeAnswer(await stub.answer(programId.value, answer.value)).pipe(Effect.result));
			return Result.match(outcome, {
				onFailure: () => toolResult(id, { ok: false, error: "could not decode answer outcome" }, true),
				onSuccess: (answered) =>
					Result.match(answered, {
						onSuccess: (snap) => toolResult(id, snap),
						onFailure: (refused) => toolResult(id, { ok: false, refused }, true),
					}),
			});
		}
		if (name === "amber_kill") {
			await stub.kill(programId.value);
			return toolResult(id, { ok: true, id: programId.value, killed: true });
		}
		return mcpJson({ jsonrpc: "2.0", id, error: { code: -32601, message: `Unknown tool: ${name}` } }, 400);
	} catch (err) {
		return toolResult(id, { ok: false, error: err instanceof Error ? err.message : String(err) }, true);
	}
}
