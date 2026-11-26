import { Command, Head, UiSchema } from "@effect/ui";
import { Html } from "@effect/ui/html";
import { Effect, Option, Schema } from "effect";
import { HttpClient, HttpClientResponse } from "effect/http";
import { isEscalated, SWARM_PATH, SwarmRun } from "../../../shared/swarm";
import { swarmView } from "./view";

export const SwarmPhase = UiSchema.TaggedEnum({
	Idle: {},
	Running: {},
	Done: { run: SwarmRun, open: Schema.Option(Schema.Number) },
	Failed: { reason: Schema.String },
});

export type SwarmPhase = typeof SwarmPhase.Type;

export const isSwarmRunning = SwarmPhase.is("Running");

export const SwarmModel = Schema.Struct({ phase: SwarmPhase });

export type SwarmModel = typeof SwarmModel.Type;

export const SwarmMessage = UiSchema.TaggedEnum({
	ClickedRun: {},
	ClickedItem: { index: Schema.Number },
	GotRun: { run: SwarmRun },
	FailedRun: { reason: Schema.String },
});

export type SwarmMessage = typeof SwarmMessage.Type;

export class RunSwarm extends Command.Service<RunSwarm>()("amber/RunSwarm", {
	args: {},
	success: SwarmMessage,
}) {
	static readonly layer = this.toLayer(
		Effect.gen(function* () {
			const client = yield* HttpClient.HttpClient;

			return () =>
				client.post(SWARM_PATH).pipe(
					Effect.flatMap(HttpClientResponse.filterStatusOk),
					Effect.flatMap(HttpClientResponse.schemaBodyJson(SwarmRun)),
					Effect.map((run) => SwarmMessage.GotRun({ run })),
					Effect.catch((error) => Effect.succeed(SwarmMessage.FailedRun({ reason: error.message }))),
				);
		}),
	);
}

export const initialSwarmModel: SwarmModel = { phase: SwarmPhase.Idle() };

const firstPaused = (run: SwarmRun): Option.Option<number> => {
	const index = run.items.findIndex((item) => isEscalated(item.route));

	return index < 0 ? Option.none() : Option.some(index);
};

const toggle = (open: Option.Option<number>, index: number): Option.Option<number> => (Option.contains(open, index) ? Option.none() : Option.some(index));

export const SwarmPage = Html.component({
	name: "SwarmPage",
	model: SwarmModel,
	message: SwarmMessage,
}).make({
	init: () => initialSwarmModel,
	update: {
		ClickedRun: ($) => (isSwarmRunning($.model.phase) ? $.model : $.evolve({ phase: SwarmPhase.Running() }).run(RunSwarm.make({}))),
		ClickedItem: ($, { index }) =>
			SwarmPhase.match($.model.phase, {
				Done: ({ run, open }) => ({ phase: SwarmPhase.Done({ run, open: toggle(open, index) }) }),
				Idle: () => $.model,
				Running: () => $.model,
				Failed: () => $.model,
			}),
		GotRun: (_, { run }) => ({ phase: SwarmPhase.Done({ run, open: firstPaused(run) }) }),
		FailedRun: (_, { reason }) => ({ phase: SwarmPhase.Failed({ reason }) }),
	},
	head: () => [Head.title("amber · swarm")],
	view: swarmView,
});
