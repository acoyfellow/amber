import { Effect, Option, Schema } from "effect";
import type { Update } from "foldkit";
import { Command } from "foldkit";
import { FetchHttpClient, HttpClient, HttpClientResponse } from "effect/http";
import { defineMessageUnion } from "foldkit/message";
import { defineTaggedUnion } from "foldkit/schema";
import { isEscalated, SWARM_PATH, SwarmRun } from "../../../shared/swarm";

export const SwarmPhase = defineTaggedUnion({
	Idle: {},
	Running: {},
	Done: { run: SwarmRun, open: Schema.Option(Schema.Number) },
	Failed: { reason: Schema.String },
});

export type SwarmPhase = typeof SwarmPhase.Type;

export const isSwarmRunning = SwarmPhase.isAnyOf(["Running"]);

export const SwarmModel = Schema.Struct({ phase: SwarmPhase });

export type SwarmModel = typeof SwarmModel.Type;

export const SwarmMessage = defineMessageUnion({
	ClickedRun: {},
	ClickedItem: { index: Schema.Number },
	GotRun: { run: SwarmRun },
	FailedRun: { reason: Schema.String },
});

export type SwarmMessage = typeof SwarmMessage.Type;

export const RunSwarm = Command.define("RunSwarm", {
	messages: [SwarmMessage.GotRun, SwarmMessage.FailedRun],
	execute: HttpClient.post(SWARM_PATH).pipe(
		Effect.flatMap(HttpClientResponse.filterStatusOk),
		Effect.flatMap(HttpClientResponse.schemaBodyJson(SwarmRun)),
		Effect.map((run) => SwarmMessage.GotRun({ run })),
		Effect.catch((error) => Effect.succeed(SwarmMessage.FailedRun({ reason: error.message }))),
		Effect.provide(FetchHttpClient.layer),
	),
});

export const initialSwarmModel: SwarmModel = { phase: SwarmPhase.Idle() };

type SwarmReturn = Update.Return<SwarmModel, SwarmMessage>;

const firstPaused = (run: SwarmRun): Option.Option<number> => {
	const index = run.items.findIndex((item) => isEscalated(item.route));

	return index < 0 ? Option.none() : Option.some(index);
};

const toggle = (open: Option.Option<number>, index: number): Option.Option<number> => (Option.contains(open, index) ? Option.none() : Option.some(index));

export const swarmUpdate = (model: SwarmModel, message: SwarmMessage): SwarmReturn =>
	SwarmMessage.match<SwarmReturn>(message, {
		ClickedRun: () => (isSwarmRunning(model.phase) ? { model } : { model: { phase: SwarmPhase.Running() }, commands: [RunSwarm()] }),
		ClickedItem: ({ index }) =>
			SwarmPhase.match(model.phase, {
				Done: ({ run, open }) => ({ model: { phase: SwarmPhase.Done({ run, open: toggle(open, index) }) } }),
				Idle: () => ({ model }),
				Running: () => ({ model }),
				Failed: () => ({ model }),
			}),
		GotRun: ({ run }) => ({ model: { phase: SwarmPhase.Done({ run, open: firstPaused(run) }) } }),
		FailedRun: ({ reason }) => ({ model: { phase: SwarmPhase.Failed({ reason }) } }),
	});
