import { Effect, Match, Option, Result, Schema } from "effect";
import { buildAskIdempotencyKey, isTimerWaitCall, validateCallbackUrl } from "../shared/callback";
import { AnswerOutcomeJson, AnswerText, Failed, isWaiting, ProgramId, type Snapshot, SnapshotJson, Source } from "../shared/protocol";
import type { Program } from "./program";

export interface AmberMcpEnv {
	readonly PROGRAM: DurableObjectNamespace<Program>;
}

export interface PendingAskContract {
	readonly idempotencyKey: string;
	readonly programId: string;
	readonly step: number;
	readonly tool: string;
	readonly question: string;
	readonly options: readonly string[] | null;
	readonly rawArgs: Schema.Json;
	readonly callbackContract: {
		readonly resumeEndpoint: string;
		readonly resumeMcpTool: "amber_answer";
		readonly method: "POST";
		readonly headers: { readonly "content-type": "application/json"; readonly "x-amber-idempotency-key": string };
		readonly bodyExample: { readonly id: string; readonly answer: Schema.Json; readonly idempotencyKey: string };
	};
}

const AskArgs = Schema.Struct({
	question: Schema.optional(Schema.String),
	text: Schema.optional(Schema.String),
	why: Schema.optional(Schema.String),
	options: Schema.optional(Schema.Array(Schema.String)),
});

const decodeAskArgs = Schema.decodeUnknownOption(Schema.fromJsonString(AskArgs));

const decodeJson = Schema.decodeUnknownOption(Schema.fromJsonString(Schema.Json));

const decodeSnapshot = Schema.decodeEffect(SnapshotJson);

const decodeAnswer = Schema.decodeEffect(AnswerOutcomeJson);

const decodeId = Schema.decodeUnknownOption(ProgramId);

const decodeSource = Schema.decodeUnknownOption(Source);

const decodeAnswerText = Schema.decodeUnknownOption(AnswerText);

const decodeOptionalText = Schema.decodeUnknownOption(Schema.String.check(Schema.isMinLength(1)));

const RpcParams = Schema.Struct({
	name: Schema.optional(Schema.String),
	arguments: Schema.optional(
		Schema.Struct({
			id: Schema.optional(Schema.String),
			source: Schema.optional(Schema.String),
			callbackUrl: Schema.optional(Schema.String),
			answer: Schema.optional(Schema.Json),
			idempotencyKey: Schema.optional(Schema.String),
		}),
	),
});

const RpcEnvelope = Schema.Struct({
	id: Schema.optional(Schema.NullOr(Schema.Union([Schema.String, Schema.Number]))),
	method: Schema.optional(Schema.String),
	params: Schema.optional(RpcParams),
});

const decodeRpc = Schema.decodeUnknownOption(Schema.fromJsonString(RpcEnvelope));

export function extractPendingAsk(snap: Snapshot): PendingAskContract | null {
	if (Option.isNone(snap.outcome) || !isWaiting(snap.outcome.value)) return null;

	const waiting = snap.outcome.value;

	if (isTimerWaitCall(waiting.call.name)) return null;

	const parsedAsk = decodeAskArgs(waiting.call.args);
	const rawArgs = Option.getOrElse(decodeJson(waiting.call.args), () => waiting.call.args);

	const question = Option.match(parsedAsk, {
		onNone: () => `${waiting.call.name}(${waiting.call.args})`,
		onSome: (val) => val.question ?? val.text ?? val.why ?? `${waiting.call.name}(${waiting.call.args})`,
	});

	const options = Option.match(parsedAsk, {
		onNone: () => null,
		onSome: (val) => val.options ?? null,
	});

	const idempotencyKey = buildAskIdempotencyKey(snap.id, snap.totalSteps, waiting.call.name);

	return {
		idempotencyKey,
		programId: snap.id,
		step: snap.totalSteps,
		tool: waiting.call.name,
		question,
		options,
		rawArgs,
		callbackContract: {
			resumeEndpoint: `/api/p/${snap.id}/answer`,
			resumeMcpTool: "amber_answer",
			method: "POST",
			headers: {
				"content-type": "application/json",
				"x-amber-idempotency-key": idempotencyKey,
			},
			bodyExample: {
				id: snap.id,
				answer: options && options.length > 0 ? (options[0] ?? true) : true,
				idempotencyKey,
			},
		},
	};
}

const isFailed = Schema.is(Failed);

const toWireOutcome = (outcome: Snapshot["outcome"]) =>
	Option.match(outcome, {
		onNone: () => null,
		onSome: (val) =>
			Match.value(val).pipe(
				Match.tag("Failed", (failed) =>
					failed.reason.startsWith("Killed:") ? { _tag: "Killed" as const, reason: failed.reason } : failed,
				),
				Match.orElse((other) => other),
			),
	});

const isKilledSnapshot = (snap: Snapshot): boolean =>
	Option.exists(snap.outcome, (val) => isFailed(val) && val.reason.startsWith("Killed:"));

const enrichSnapshot = (snap: Snapshot): string => {
	const wireOutcome = toWireOutcome(snap.outcome);

	return JSON.stringify(
		{
			id: snap.id,
			outcome: wireOutcome,
			pendingAsk: isKilledSnapshot(snap) ? null : extractPendingAsk(snap),
			steps: snap.steps,
			totalSteps: snap.totalSteps,
			kills: snap.kills,
			objects: snap.objects,
			current: snap.current,
			deltaBytes: snap.deltaBytes,
			baseSha: snap.baseSha,
		},
		null,
		2,
	);
};

const CORS_HEADERS = {
	"access-control-allow-origin": "*",
	"access-control-allow-methods": "POST, OPTIONS",
	"access-control-allow-headers": "content-type, accept, mcp-session-id, authorization",
};

const mcpJsonText = (jsonText: string, status = 200): Response =>
	new Response(jsonText, {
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
				callbackUrl: {
					type: "string",
					description: "Optional webhook URL to receive POST event='amber.waiting' with pendingAsk + idempotencyKey whenever the program pauses on tool('ask', ...).",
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
				idempotencyKey: {
					type: "string",
					description: "Optional idempotency key from pendingAsk.idempotencyKey so duplicate webhook/HITL deliveries return the post-answer snapshot instead of NotWaiting.",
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

const toolTextResult = (id: string | number | null, text: string, isError = false): Response => {
	const result = isError
		? { content: [{ type: "text", text }], isError: true }
		: { content: [{ type: "text", text }] };

	return mcpJsonText(JSON.stringify({ jsonrpc: "2.0", id, result }));
};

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

		return mcpJsonText(
			JSON.stringify({
				name: "amber",
				version: "0.2.0",
				protocolVersion: "2025-03-26",
				transport: "streamable-http",
				endpoint: "/mcp",
				tools: MCP_TOOLS.map((t) => t.name),
			}),
		);
	}

	if (request.method !== "POST") {
		return new Response(null, {
			status: 405,
			headers: { ...CORS_HEADERS, allow: "GET, POST, OPTIONS" },
		});
	}

	const rawBody = await request.text();
	const parsedRpc = decodeRpc(rawBody);

	if (Option.isNone(parsedRpc)) {
		return mcpJsonText(JSON.stringify({ jsonrpc: "2.0", id: null, error: { code: -32700, message: "Parse error" } }), 400);
	}

	const rpc = parsedRpc.value;
	const id = rpc.id ?? null;
	const method = rpc.method ?? "";

	if (method === "initialize") {
		return mcpJsonText(
			JSON.stringify({
				jsonrpc: "2.0",
				id,
				result: {
					protocolVersion: "2025-03-26",
					capabilities: { tools: {} },
					serverInfo: { name: "amber", version: "0.2.0" },
				},
			}),
		);
	}

	if (method.startsWith("notifications/")) {
		return new Response(null, { status: 202, headers: CORS_HEADERS });
	}

	if (method === "ping") {
		return mcpJsonText(JSON.stringify({ jsonrpc: "2.0", id, result: {} }));
	}

	if (method === "resources/list") {
		return mcpJsonText(JSON.stringify({ jsonrpc: "2.0", id, result: { resources: [] } }));
	}

	if (method === "prompts/list") {
		return mcpJsonText(JSON.stringify({ jsonrpc: "2.0", id, result: { prompts: [] } }));
	}

	if (method === "tools/list") {
		return mcpJsonText(JSON.stringify({ jsonrpc: "2.0", id, result: { tools: MCP_TOOLS } }));
	}

	if (method !== "tools/call") {
		return mcpJsonText(JSON.stringify({ jsonrpc: "2.0", id, error: { code: -32601, message: `Unknown method: ${method}` } }), 400);
	}

	const name = rpc.params?.name ?? "";
	const args = rpc.params?.arguments ?? {};
	const programId = decodeId((args.id ?? "").trim());

	if (Option.isNone(programId)) {
		return toolTextResult(id, JSON.stringify({ ok: false, error: "bad program id: use lowercase letters, digits and dashes" }, null, 2), true);
	}

	const stub = env.PROGRAM.getByName(programId.value);

	try {
		if (name === "amber_snapshot") {
			const raw = await stub.snapshot(programId.value);
			const parsed = await Effect.runPromise(decodeSnapshot(raw));

			return toolTextResult(id, enrichSnapshot(parsed));
		}

		if (name === "amber_start") {
			const source = decodeSource(args.source ?? "");

			if (Option.isNone(source)) {
				return toolTextResult(id, JSON.stringify({ ok: false, error: "source must be 1 to 8000 characters" }, null, 2), true);
			}

			let cbUrl: string | null = null;

			if (args.callbackUrl !== undefined && args.callbackUrl.trim().length > 0) {
				const checked = validateCallbackUrl(args.callbackUrl);

				if (Result.isFailure(checked)) {
					return toolTextResult(id, JSON.stringify({ ok: false, error: checked.failure }, null, 2), true);
				}

				cbUrl = checked.success;
			}

			const raw = await stub.start(programId.value, source.value, cbUrl);
			const parsed = await Effect.runPromise(decodeSnapshot(raw));

			return toolTextResult(id, enrichSnapshot(parsed));
		}

		if (name === "amber_answer") {
			const normalizeRawAnswer = (val: Schema.Json | undefined): string => {
				if (Schema.is(Schema.String)(val)) {
					return Option.isSome(decodeJson(val)) ? val : JSON.stringify(val);
				}

				return JSON.stringify(val ?? null);
			};

			const rawAnswer = normalizeRawAnswer(args.answer);
			const answer = decodeAnswerText(rawAnswer);

			if (Option.isNone(answer)) {
				return toolTextResult(id, JSON.stringify({ ok: false, error: "answer must be 1 to 16000 characters of JSON" }, null, 2), true);
			}

			const idemKey = Option.getOrNull(decodeOptionalText(args.idempotencyKey));
			const outcome = await Effect.runPromise(decodeAnswer(await stub.answer(programId.value, answer.value, idemKey)).pipe(Effect.result));

			return Result.match(outcome, {
				onFailure: () => toolTextResult(id, JSON.stringify({ ok: false, error: "could not decode answer outcome" }, null, 2), true),
				onSuccess: (answered) =>
					Result.match(answered, {
						onSuccess: (snap) => toolTextResult(id, enrichSnapshot(snap)),
						onFailure: (refused) => toolTextResult(id, JSON.stringify({ ok: false, refused }, null, 2), true),
					}),
			});
		}

		if (name === "amber_kill") {
			const beforeSnap = await Effect.runPromise(decodeSnapshot(await stub.snapshot(programId.value)));
			const beforeKills = beforeSnap.kills.length;

			const cancelRaw = await stub.cancel(programId.value).catch(async () => {
				await stub.kill(programId.value, true).catch(() => undefined);

				return env.PROGRAM.getByName(programId.value).snapshot(programId.value);
			});

			const afterSnap = await Effect.runPromise(decodeSnapshot(cancelRaw));

			if (afterSnap.kills.length > beforeKills) {
				return toolTextResult(
					id,
					JSON.stringify(
						{
							ok: true,
							id: programId.value,
							killed: true,
							killsCount: afterSnap.kills.length,
							outcome: toWireOutcome(afterSnap.outcome),
							pendingAsk: null,
						},
						null,
						2,
					),
				);
			}

			return toolTextResult(id, JSON.stringify({ ok: false, error: "kill did not persist" }, null, 2), true);
		}

		return mcpJsonText(JSON.stringify({ jsonrpc: "2.0", id, error: { code: -32601, message: `Unknown tool: ${name}` } }), 400);
	} catch (err) {
		return toolTextResult(id, JSON.stringify({ ok: false, error: err instanceof Error ? err.message : String(err) }, null, 2), true);
	}
}
