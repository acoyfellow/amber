import { DurableObject } from "cloudflare:workers";
import { DurabilityAlarms } from "durability";
import { DurabilitySocket, event } from "durability/socket";
import { Match, Option, Result, Schema } from "effect";
import { DurableScript, durabilityStorage, external, type Outcome as AmberOutcome, type Tools, write } from "../../src";
import wasm from "../../engine/dq.wasm";
import { buildAskIdempotencyKey, isTimerWaitCall, validateCallbackUrl } from "../shared/callback";
import {
	AnswerOutcomeJson,
	BadAnswer,
	Failed,
	Finished,
	isLive,
	isRunning,
	isWaiting,
	Kill,
	MAX_SLICES,
	NotWaiting,
	Outcome,
	ProgramId,
	Running,
	type Snapshot,
	SnapshotJson,
	Step,
	type Trigger,
	Waiting,
} from "../shared/protocol";

export const BUDGET_TICKS = 50;

export const SLICE_GAP_MS = 120;

const KEEP_STEPS = 60;

const KEEP_OBJECTS = 500;

const KEEP_NOTIFIED_KEYS = 100;

const CheckpointArgs = Schema.Struct({
	label: Schema.optional(Schema.String),
	data: Schema.optional(Schema.Json),
});

const decodeCheckpointArgs = Schema.decodeUnknownOption(CheckpointArgs);

const CHECKPOINT_TOOL = write(Schema.Unknown, (args, context) => {
	const parsed = decodeCheckpointArgs(args);
	const label = Option.flatMap(parsed, (value) => Option.fromNullishOr(value.label));
	const data = Option.flatMap(parsed, (value) => Option.fromNullishOr(value.data));

	return {
		saved: Option.getOrElse(label, () => `step-${context.step}`),
		step: context.step,
		at: Date.now(),
		data: Option.getOrNull(data),
	};
});

const ANY_TOOL = external(Schema.Unknown);

const anyTool: Tools = new Proxy(
	{ checkpoint: CHECKPOINT_TOOL },
	{ get: (target, prop) => (prop === "checkpoint" ? target.checkpoint : ANY_TOOL) },
);

const AskArgs = Schema.Struct({
	question: Schema.optional(Schema.String),
	text: Schema.optional(Schema.String),
	why: Schema.optional(Schema.String),
	options: Schema.optional(Schema.Array(Schema.String)),
});

const decodeAskArgs = Schema.decodeUnknownOption(Schema.fromJsonString(AskArgs));

const Meta = Schema.Struct({
	id: ProgramId,
	outcome: Schema.OptionFromNullOr(Outcome),
	token: Schema.NullOr(Schema.String),
	steps: Schema.Array(Step),
	totalSteps: Schema.Number,
	kills: Schema.Array(Kill),
	objects: Schema.Array(Schema.String),
	baseSha: Schema.String,
	callbackUrl: Schema.optional(Schema.NullOr(Schema.String)),
	answeredKeys: Schema.optional(Schema.Record(Schema.String, Schema.String)),
	notifiedKeys: Schema.optional(Schema.Array(Schema.String)),
});

type Meta = typeof Meta.Type;

const MetaJson = Schema.fromJsonString(Schema.toCodecJson(Meta));

const encodeMeta = Schema.encodeSync(MetaJson);

const decodeMeta = Schema.decodeUnknownOption(MetaJson);

const encodeSnapshot = Schema.encodeSync(SnapshotJson);

const encodeAnswer = Schema.encodeSync(AnswerOutcomeJson);

const checkJson = Schema.decodeUnknownOption(Schema.fromJsonString(Schema.Json));

const META_KEY = "site:meta";

const emptyMeta = (id: ProgramId, callbackUrl: string | null = null): Meta => ({
	id,
	outcome: Option.none(),
	token: null,
	steps: [],
	totalSteps: 0,
	kills: [],
	objects: [],
	baseSha: "",
	callbackUrl,
	answeredKeys: {},
	notifiedKeys: [],
});

const isFailed = Schema.is(Failed);

const isKilledOutcome = (outcome: Outcome): boolean => isFailed(outcome) && outcome.reason.startsWith("Killed:");

const stateOf = (outcome: Option.Option<Outcome>): string => Option.match(outcome, { onNone: () => "empty", onSome: (current) => current._tag });

const resultText = (result: Schema.Json): string => (Schema.is(Schema.String)(result) ? result : JSON.stringify(result));

const toProtocol = (outcome: AmberOutcome): Outcome =>
	Match.value(outcome).pipe(
		Match.tagsExhaustive({
			Waiting: ({ name, args }) => Waiting.make({ call: { name, args: JSON.stringify(args ?? null) } }),
			Running: () => Running.make({}),
			Finished: ({ result }) => Finished.make({ result: resultText(Schema.decodeUnknownSync(Schema.Json)(result ?? null)) }),
			Failed: ({ error, message }) => Failed.make({ reason: error === "ScriptError" ? message : `${error}: ${message}` }),
		}),
	);

const tokenOf = (outcome: AmberOutcome): string | null =>
	Match.value(outcome).pipe(
		Match.tag("Waiting", ({ token }) => token),
		Match.orElse(() => null),
	);

const capped = (outcome: Outcome, totalSteps: number): Outcome => (isRunning(outcome) && totalSteps >= MAX_SLICES ? Failed.make({ reason: `stopped after ${MAX_SLICES} slices` }) : outcome);

const thrown = (error: Error): Outcome => Failed.make({ reason: `${error.name}: ${error.message}` });

export class Program extends DurableObject {
	private readonly object = crypto.randomUUID().slice(0, 8);

	private logs: Array<string> = [];

	readonly socket = new DurabilitySocket({
		context: this.ctx,
		channel: "amber",
		inbound: {},
		outbound: { snapshot: event<string>() },
		retention: 32,
	});

	private readonly alarms = new DurabilityAlarms({
		context: this.ctx,
		channel: "amber",
		alarmMinDelayMs: 1_000,
		handlers: {
			slice: () => this.onSlice(),
		},
	});

	private readonly script = new DurableScript({
		programId: this.ctx.id.toString(),
		storage: durabilityStorage(this.ctx.storage, this.alarms.slice),
		wasm,
		budgetTicks: BUDGET_TICKS,
		sliceGapMs: SLICE_GAP_MS,
		tools: anyTool,
		log: (line) => this.logs.push(line),
	});

	private load(id: ProgramId): Meta {
		return Option.getOrElse(decodeMeta(this.ctx.storage.kv.get<string>(META_KEY)), () => emptyMeta(id));
	}

	private save(meta: Meta): Meta {
		this.ctx.storage.kv.put(META_KEY, encodeMeta(meta));

		return meta;
	}

	private async snapshotOf(meta: Meta): Promise<Snapshot> {
		const status = await this.script.status();

		return {
			id: meta.id,
			outcome: meta.outcome,
			steps: meta.steps,
			totalSteps: meta.totalSteps,
			kills: meta.kills,
			objects: new Set(meta.objects).size,
			current: this.object,
			deltaBytes: Option.match(status, { onNone: () => 0, onSome: (current) => (Option.exists(meta.outcome, isLive) ? current.snapshotBytes : 0) }),
			baseSha: Option.match(status, { onNone: () => meta.baseSha, onSome: (current) => current.baseSha }),
		};
	}

	private async record(previous: Meta, trigger: Trigger, answer: Option.Option<string>, work: () => Promise<AmberOutcome>): Promise<Meta> {
		const startedAt = Date.now();

		this.logs = [];

		const ran = await work().then(
			(amber) => ({ outcome: capped(toProtocol(amber), previous.totalSteps + 1), token: tokenOf(amber) }),
			(error: Error) => ({ outcome: thrown(error), token: null }),
		);

		const outcome = ran.outcome;

		if (!isLive(outcome)) await this.alarms.slice.cancel();

		const status = await this.script.status();

		const step: Step = {
			n: previous.totalSteps + 1,
			at: startedAt,
			trigger,
			answer,
			outcome,
			deltaBytes: isLive(outcome) ? Option.match(status, { onNone: () => 0, onSome: (current) => current.snapshotBytes }) : 0,
			object: this.object,
			ms: Date.now() - startedAt,
			logs: this.logs,
		};

		const saved = this.save({
			...previous,
			outcome: Option.some(outcome),
			token: ran.token,
			steps: [...previous.steps, step].slice(-KEEP_STEPS),
			totalSteps: step.n,
			objects: [...previous.objects, this.object].slice(-KEEP_OBJECTS),
			baseSha: Option.match(status, { onNone: () => previous.baseSha, onSome: (current) => current.baseSha }),
		});

		this.socket.snapshot(encodeSnapshot(await this.snapshotOf(saved)));

		return saved;
	}

	private async notifyCallbackIfWaiting(meta: Meta): Promise<Meta> {
		const cbUrl = meta.callbackUrl ?? null;

		if (!cbUrl || meta.token === null) return meta;

		if (Option.isNone(meta.outcome) || !isWaiting(meta.outcome.value)) return meta;

		const waiting = meta.outcome.value;

		if (isTimerWaitCall(waiting.call.name)) return meta;

		const checkedUrl = validateCallbackUrl(cbUrl);

		if (Result.isFailure(checkedUrl)) return meta;

		const idempotencyKey = buildAskIdempotencyKey(meta.id, meta.totalSteps, waiting.call.name);
		const alreadyNotified = meta.notifiedKeys ?? [];

		if (alreadyNotified.includes(idempotencyKey)) return meta;

		const marked = this.save({
			...meta,
			notifiedKeys: [...alreadyNotified, idempotencyKey].slice(-KEEP_NOTIFIED_KEYS),
		});

		const parsed = decodeAskArgs(waiting.call.args);

		const question = Option.match(parsed, {
			onNone: () => `${waiting.call.name}(${waiting.call.args})`,
			onSome: (val) => val.question ?? val.text ?? val.why ?? `${waiting.call.name}(${waiting.call.args})`,
		});

		const options = Option.match(parsed, {
			onNone: () => null,
			onSome: (val) => val.options ?? null,
		});

		const payload = {
			event: "amber.waiting",
			programId: marked.id,
			token: marked.token,
			idempotencyKey,
			step: marked.totalSteps,
			tool: waiting.call.name,
			question,
			options,
			resumeEndpoint: `/api/p/${marked.id}/answer`,
			resumeMcpTool: "amber_answer",
		};

		await fetch(checkedUrl.success, {
			method: "POST",
			headers: {
				"content-type": "application/json",
				"x-amber-event": "amber.waiting",
				"x-amber-idempotency-key": idempotencyKey,
			},
			body: JSON.stringify(payload),
			signal: AbortSignal.timeout(5000),
		}).catch(() => undefined);

		return marked;
	}

	private exclusive<A>(work: () => Promise<A>): Promise<A> {
		return this.ctx.blockConcurrencyWhile(work);
	}

	snapshot(id: ProgramId): Promise<string> {
		return this.exclusive(async () => encodeSnapshot(await this.snapshotOf(this.load(id))));
	}

	start(id: ProgramId, source: string, callbackUrl: string | null = null): Promise<string> {
		return this.exclusive(async () => {
			let safeCallbackUrl: string | null = null;

			if (callbackUrl !== null && callbackUrl.trim().length > 0) {
				const checked = validateCallbackUrl(callbackUrl);

				if (Result.isFailure(checked)) {
					const failed = this.save({
						...emptyMeta(id),
						outcome: Option.some(Failed.make({ reason: checked.failure })),
					});

					return encodeSnapshot(await this.snapshotOf(failed));
				}

				safeCallbackUrl = checked.success;
			}

			const meta = await this.record(emptyMeta(id, safeCallbackUrl), "start", Option.none(), () => this.script.run(source));
			const notified = await this.notifyCallbackIfWaiting(meta);

			return encodeSnapshot(await this.snapshotOf(notified));
		});
	}

	answer(id: ProgramId, answer: string, idempotencyKey: string | null = null): Promise<string> {
		return this.exclusive(async () => {
			const meta = this.load(id);

			if (Option.exists(meta.outcome, isKilledOutcome)) {
				return encodeAnswer(Result.fail(new NotWaiting({ state: "Killed" })));
			}

			const prevAnswered = meta.answeredKeys ?? {};

			if (idempotencyKey && idempotencyKey in prevAnswered) {
				return encodeAnswer(Result.succeed(await this.snapshotOf(meta)));
			}

			if (!Option.exists(meta.outcome, isWaiting) || meta.token === null) return encodeAnswer(Result.fail(new NotWaiting({ state: stateOf(meta.outcome) })));

			const parsed = checkJson(answer);

			if (Option.isNone(parsed)) return encodeAnswer(Result.fail(new BadAnswer({ reason: "not JSON" })));

			const token = meta.token;
			const next = await this.record(meta, "answer", Option.some(answer), () => this.script.answer(token, parsed.value));

			const updated = idempotencyKey
				? this.save({
						...next,
						answeredKeys: {
							...prevAnswered,
							[idempotencyKey]: token,
							[token]: token,
						},
					})
				: next;

			const notified = await this.notifyCallbackIfWaiting(updated);

			return encodeAnswer(Result.succeed(await this.snapshotOf(notified)));
		});
	}

	cancel(id: ProgramId): Promise<string> {
		return this.exclusive(async () => {
			const meta = this.load(id);

			await this.alarms.slice.cancel();

			const next = this.save({
				...meta,
				outcome: Option.some(Failed.make({ reason: "Killed: cancelled via amber_kill" })),
				token: null,
				kills: [...meta.kills, { at: Date.now(), afterStep: meta.totalSteps, object: this.object }],
			});

			const encoded = encodeSnapshot(await this.snapshotOf(next));

			this.socket.snapshot(encoded);

			return encoded;
		});
	}

	async kill(id: ProgramId, terminal = false): Promise<void> {
		await this.exclusive(async () => {
			const meta = this.load(id);

			if (terminal) {
				await this.alarms.slice.cancel();

				const next = this.save({
					...meta,
					outcome: Option.some(Failed.make({ reason: "Killed: cancelled via amber_kill" })),
					token: null,
					kills: [...meta.kills, { at: Date.now(), afterStep: meta.totalSteps, object: this.object }],
				});

				this.socket.snapshot(encodeSnapshot(await this.snapshotOf(next)));

				return;
			}

			this.save({ ...meta, kills: [...meta.kills, { at: Date.now(), afterStep: meta.totalSteps, object: this.object }] });
		});

		this.ctx.abort("killed on request");
	}

	private async onSlice(): Promise<void> {
		const stored = decodeMeta(this.ctx.storage.kv.get<string>(META_KEY));

		if (Option.isNone(stored)) return;

		const meta = stored.value;

		await this.exclusive(async () => {
			if (Option.exists(meta.outcome, isRunning)) {
				const next = await this.record(meta, "alarm", Option.none(), () => this.script.alarm());

				await this.notifyCallbackIfWaiting(next);
			} else {
				await this.script.alarm().catch(() => undefined);
			}
		});
	}

	override alarm(info?: AlarmInvocationInfo): Promise<void> {
		return this.alarms.alarm(info);
	}

	override fetch(request: Request): Promise<Response> {
		return this.socket.fetch(request);
	}

	override webSocketMessage(ws: WebSocket, message: string | ArrayBuffer): Promise<void> {
		return this.socket.webSocketMessage(ws, message);
	}

	override webSocketClose(ws: WebSocket): void {
		this.socket.webSocketClose(ws);
	}
}
