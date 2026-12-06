import { DurableObject } from "cloudflare:workers";
import { Durability, type DurableCall } from "durability";
import { Option, Schema } from "effect";
import { type ApprovalState, ApprovalStateJson, LoopReplyJson, MachineReplyJson } from "../../shared/bench";
import { loopSum } from "./state-machine";

const encodeState = Schema.encodeSync(ApprovalStateJson);

const decodeState = Schema.decodeUnknownOption(ApprovalStateJson);

const encodeReply = Schema.encodeSync(MachineReplyJson);

const encodeLoop = Schema.encodeSync(LoopReplyJson);

const sleep = (ms: number): Promise<void> => new Promise((resolve) => setTimeout(resolve, ms));

export class DurabilityProgram extends DurableObject {
	private readonly object = crypto.randomUUID().slice(0, 8);

	private readonly ops = new Durability({
		context: this.ctx,
		alarmMinDelayMs: 1_000,
		handlers: {
			decide: async ({ payload }: DurableCall<{ readonly ok: boolean }>) => {
				const state = this.load();

				if (state.next >= state.total) return encodeReply({ state, object: this.object, storedBytes: 0 });

				return this.save({ ...state, next: state.next + 1, decided: [...state.decided, { id: state.next, ok: payload.ok }] });
			},
			loop: async ({ payload }: DurableCall<{ readonly limit: number }>) => encodeLoop({ sum: loopSum(payload.limit), object: this.object }),
		},
	});

	private load(): ApprovalState {
		return Option.getOrElse(decodeState(this.ctx.storage.kv.get<string>("state")), () => ({ total: 0, next: 0, decided: [] }));
	}

	private save(state: ApprovalState): string {
		const stored = encodeState(state);

		this.ctx.storage.kv.put("state", stored);

		return encodeReply({ state, object: this.object, storedBytes: stored.length });
	}

	begin(total: number): string {
		return this.save({ total, next: 0, decided: [] });
	}

	async answer(ok: boolean): Promise<string> {
		const id = `decide-${this.load().next}`;

		await this.ops.decide({ id, payload: { ok } });

		for (;;) {
			const res = await this.ops.decide.getResult(id);

			if (res.status === "completed") return res.result;

			if (res.status === "failed") throw new Error(res.error.message);

			await sleep(5);
		}
	}

	async loop(limit: number): Promise<string> {
		const id = `loop-${limit}`;

		await this.ops.loop({ id, payload: { limit } });

		for (;;) {
			const res = await this.ops.loop.getResult(id);

			if (res.status === "completed") return res.result;

			if (res.status === "failed") throw new Error(res.error.message);

			await sleep(5);
		}
	}

	kill(): void {
		this.ctx.abort("killed by the benchmark");
	}

	override alarm(info?: AlarmInvocationInfo): Promise<void> {
		return this.ops.alarm(info);
	}
}
