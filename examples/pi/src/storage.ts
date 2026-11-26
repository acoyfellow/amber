import { mkdirSync, readdirSync, readFileSync, renameSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import type { Change, ScriptStorage, StoredValue } from "../../../src/index.ts";

const BINARY = "b64:";

const TEXT = "txt:";

const encode = (value: StoredValue): string => (typeof value === "string" ? TEXT + value : BINARY + Buffer.from(value).toString("base64"));

const decode = (stored: string): StoredValue => (stored.startsWith(BINARY) ? new Uint8Array(Buffer.from(stored.slice(BINARY.length), "base64")) : stored.slice(TEXT.length));

const DATA_FILE = "data.json";

export const fileStorage = (directory: string): ScriptStorage => {
	mkdirSync(directory, { recursive: true });
	const path = join(directory, DATA_FILE);
	const load = (): Record<string, string> => {
		try {
			return JSON.parse(readFileSync(path, "utf8")) as Record<string, string>;
		} catch {
			return {};
		}
	};
	return {
		get: (key) => {
			const stored = load()[key];
			return stored === undefined ? undefined : decode(stored);
		},
		keys: (prefix) => Object.keys(load()).filter((key) => key.startsWith(prefix)),
		commit: (change: Change) => {
			const data = load();
			for (const key of change.delete ?? []) delete data[key];
			for (const [key, value] of change.put ?? []) data[key] = encode(value);
			const temporary = `${path}.${process.pid}.tmp`;
			writeFileSync(temporary, JSON.stringify(data));
			renameSync(temporary, path);
		},
		setAlarm: async () => undefined,
		clearAlarm: async () => undefined,
	};
};

export const listScripts = (root: string): ReadonlyArray<string> => {
	try {
		return readdirSync(root, { withFileTypes: true })
			.filter((entry) => entry.isDirectory())
			.map((entry) => entry.name);
	} catch {
		return [];
	}
};

export const removeScript = (root: string, id: string): void => rmSync(join(root, id), { recursive: true, force: true });
