import { DurabilitySocketClient } from "durability/client";
import { Effect, Option, Queue, Schema, Stream } from "effect";
import { Subscription } from "foldkit";
import { ProgramId, SnapshotJson } from "../../shared/protocol";
import type { Program } from "../../worker/program";
import { Message } from "./message";
import type { Model } from "./model";
import type { ProgramClient } from "./rpc";

const decodeSnapshot = Schema.decodeUnknownOption(SnapshotJson);

const socketUrl = (id: string): string => {
	const protocol = globalThis.location.protocol === "https:" ? "wss:" : "ws:";

	return `${protocol}//${globalThis.location.host}/api/p/${encodeURIComponent(id)}/ws`;
};

const client = new DurabilitySocketClient<Program["socket"]>({ url: socketUrl });

const liveStream = (id: string): Stream.Stream<Message> => {
	if (typeof WebSocket === "undefined" || typeof globalThis.location === "undefined") return Stream.empty;

	return Stream.callback<Message>((queue) =>
		Effect.acquireRelease(
			Effect.sync(() => {
				const conn = client.connect(id);

				const offSnapshot = conn.on.snapshot((raw) => {
					const decoded = decodeSnapshot(raw);

					if (Option.isSome(decoded)) Queue.offerUnsafe(queue, Message.GotSnapshot({ snapshot: decoded.value }));
				});

				const offResync = conn.on.resync(() => {
					Queue.offerUnsafe(queue, Message.Polled());
				});

				return () => {
					offSnapshot();
					offResync();
					conn.close();
				};
			}),
			(cleanup) => Effect.sync(cleanup),
		),
	);
};

export const subscriptions = Subscription.make<Model, Message, ProgramClient>()((entry) => ({
	live: entry(
		{ id: ProgramId },
		{
			modelToDependencies: (model) => ({ id: model.id }),
			dependenciesToStream: ({ id }) => liveStream(id),
		},
	),
}));
