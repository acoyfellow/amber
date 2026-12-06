import { describe, expect, it } from "vitest";
import { attachDurabilityScript, type DurabilityAlarmLike, durabilityStorage } from "../src/durability";
import type { StoredValue } from "../src/storage";

import { wasm } from "./support";

const fakeDoStorage = () => {
	const kv = new Map<string, StoredValue>();
	let rawAlarmCalls = 0;

	const storage = {
		kv: {
			get: <T>(key: string) => kv.get(key) as T | undefined,
			put: (key: string, value: StoredValue) => {
				kv.set(key, value);
			},
			delete: (key: string) => kv.delete(key),
			list: ({ prefix }: { prefix: string }) => Array.from(kv.entries()).filter(([k]) => k.startsWith(prefix)),
		},
		transactionSync: <A>(fn: () => A) => fn(),
		setAlarm: async () => {
			rawAlarmCalls += 1;
		},
		deleteAlarm: async () => {
			rawAlarmCalls += 1;
		},
	} as unknown as DurableObjectStorage;

	return { storage, kv, rawAlarmCalls: () => rawAlarmCalls };
};

const fakeNamedAlarm = () => {
	let scheduledAt: number | undefined;
	let cancels = 0;
	const fn = (async (at: number) => {
		scheduledAt = at;
	}) as DurabilityAlarmLike;

	Object.defineProperty(fn, "cancel", {
		value: async () => {
			const had = scheduledAt !== undefined;

			scheduledAt = undefined;
			cancels += 1;

			return had;
		},
	});

	return { alarm: fn, scheduledAt: () => scheduledAt, cancels: () => cancels };
};

describe("durabilityStorage", () => {
	it("delegates setAlarm and clearAlarm to the Durability named alarm without touching raw DO alarms", async () => {
		const backing = fakeDoStorage();
		const named = fakeNamedAlarm();
		const store = durabilityStorage(backing.storage, named.alarm);

		await store.setAlarm(123_456);
		expect(named.scheduledAt()).toBe(123_456);
		expect(backing.rawAlarmCalls()).toBe(0);

		await store.clearAlarm();
		expect(named.scheduledAt()).toBeUndefined();
		expect(named.cancels()).toBe(1);
		expect(backing.rawAlarmCalls()).toBe(0);
	});

	it("runs a multi-slice DurableScript loop via the shared Durability named alarm", async () => {
		const backing = fakeDoStorage();
		const named = fakeNamedAlarm();
		const script = attachDurabilityScript(backing.storage, named.alarm, {
			programId: "durability-loop",
			wasm,
			budgetTicks: 2,
			sliceGapMs: 50,
			tools: {},
		});

		let outcome = await script.run("let s = 0; for (let i = 0; i < 50000; i++) s += i; s");

		expect(outcome._tag).toBe("Running");
		expect(named.scheduledAt()).toBeDefined();
		expect(backing.rawAlarmCalls()).toBe(0);

		let slices = 1;

		while (outcome._tag === "Running" && slices < 30) {
			outcome = await script.alarm();
			slices += 1;
		}

		expect(outcome).toEqual({ _tag: "Finished", result: 1249975000 });
		expect(backing.rawAlarmCalls()).toBe(0);
	});
});
