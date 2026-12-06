import { DurableScript, type ScriptOptions } from "./script";
import { type ScriptStorage, storageMethods } from "./storage";

export type DurabilityAlarmLike = ((scheduledTime: number) => Promise<void>) & {
	readonly cancel: () => Promise<boolean>;
};

export const durabilityStorage = (storage: DurableObjectStorage, alarm: DurabilityAlarmLike, prefix = "amber:"): ScriptStorage => ({
	...storageMethods(storage, prefix),
	setAlarm: (at) => alarm(at),
	clearAlarm: async () => {
		await alarm.cancel();
	},
});

export const attachDurabilityScript = (
	storage: DurableObjectStorage,
	alarm: DurabilityAlarmLike,
	options: Omit<ScriptOptions, "storage"> & { readonly prefix?: string },
): DurableScript => new DurableScript({ ...options, storage: durabilityStorage(storage, alarm, options.prefix) });
