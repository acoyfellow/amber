import { Command, Component } from "@effect/ui";
import { Effect, Layer, Schema } from "effect";
import { AnswerText, ProgramId, Source } from "../../shared/protocol";
import { Message } from "./message";
import { ProgramClient } from "./rpc";

const reasonOf = (error: { readonly message: string }) => error.message;

export class Start extends Command.Service<Start>()("amber/Start", {
	args: { id: ProgramId, source: Source },
	success: Message,
}) {
	static readonly layer = this.toLayer(
		Effect.gen(function* () {
			const client = yield* ProgramClient;

			return ({ id, source }) =>
				client.Start({ id, source }).pipe(
					Effect.map((snapshot) => Message.GotSnapshot({ snapshot })),
					Effect.catch((error) => Effect.succeed(Message.FailedRequest({ reason: reasonOf(error) }))),
				);
		}),
	);
}

export class Answer extends Command.Service<Answer>()("amber/Answer", {
	args: { id: ProgramId, answer: AnswerText },
	success: Message,
}) {
	static readonly layer = this.toLayer(
		Effect.gen(function* () {
			const client = yield* ProgramClient;

			return ({ id, answer }) =>
				client.Answer({ id, answer }).pipe(
					Effect.map((snapshot) => Message.GotSnapshot({ snapshot })),
					Effect.catchTag("BadAnswer", ({ reason }) => Effect.succeed(Message.FailedRequest({ reason: `That is not JSON: ${reason}` }))),
					Effect.catchTag("NotWaiting", ({ state }) => Effect.succeed(Message.FailedRequest({ reason: `The program is not waiting (it is ${state}).` }))),
					Effect.catch((error) => Effect.succeed(Message.FailedRequest({ reason: reasonOf(error) }))),
				);
		}),
	);
}

export class Kill extends Command.Service<Kill>()("amber/Kill", {
	args: { id: ProgramId },
	success: Message,
}) {
	static readonly layer = this.toLayer(
		Effect.gen(function* () {
			const client = yield* ProgramClient;

			return ({ id }) => client.Kill({ id }).pipe(Effect.ignoreCause, Effect.as(Message.CompletedKill()));
		}),
	);
}

export class Fetch extends Command.Service<Fetch>()("amber/Fetch", {
	args: { id: ProgramId },
	success: Message,
}) {
	static readonly layer = this.toLayer(
		Effect.gen(function* () {
			const client = yield* ProgramClient;

			return ({ id }) =>
				client.Snapshot({ id }).pipe(
					Effect.map((snapshot) => Message.GotSnapshot({ snapshot })),
					Effect.catch((error) => Effect.succeed(Message.FailedRequest({ reason: reasonOf(error) }))),
				);
		}),
	);
}

export const ProgramCommandsLive = Layer.mergeAll(Start.layer, Answer.layer, Kill.layer, Fetch.layer);

export const ShowProgram = Command.make("ShowProgram", { args: { id: ProgramId } }, ({ id }) =>
	Effect.sync(() => {
		globalThis.history.replaceState(null, "", `/p/${id}`);

		return Component.noop;
	}),
);

export const StartFresh = Command.make("StartFresh", { args: {} }, () =>
	Effect.sync(() => {
		globalThis.location.assign("/");

		return Component.noop;
	}),
);

export const decodeSource = Schema.decodeUnknownOption(Source);

export const decodeAnswer = Schema.decodeUnknownOption(AnswerText);
