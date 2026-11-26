import { BrowserHost } from "@effect/ui/html";
import { Effect, Layer } from "effect";
import { FetchHttpClient } from "effect/http";
import { AgentCommandsLive } from "./agent/app";
import { BenchCommandsLive, BenchPage } from "./bench/app";
import { ProgramCommandsLive } from "./command";
import { DungeonCommandsLive } from "./dungeon/app";
import { flags, Playground } from "./main";
import { ProgramClientLive } from "./rpc";
import { RunSwarm, SwarmPage } from "./swarm/app";

const container = document.getElementById("root");

if (container !== null) {
	const pathname = globalThis.location.pathname;

	if (/^\/benchmarks\/?$/.test(pathname)) {
		const Main = BrowserHost.mount(BenchPage, {}, container).pipe(Layer.provide(BenchCommandsLive.pipe(Layer.provide(FetchHttpClient.layer))));

		Layer.launch(Main).pipe(Effect.runFork);
	} else if (/^\/swarm\/?$/.test(pathname)) {
		const Main = BrowserHost.mount(SwarmPage, {}, container).pipe(Layer.provide(RunSwarm.layer.pipe(Layer.provide(FetchHttpClient.layer))));

		Layer.launch(Main).pipe(Effect.runFork);
	} else {
		const Main = BrowserHost.mount(Playground, flags, container).pipe(
			Layer.provide(Layer.mergeAll(ProgramCommandsLive, AgentCommandsLive, DungeonCommandsLive).pipe(Layer.provide(ProgramClientLive))),
		);

		Layer.launch(Main).pipe(Effect.runFork);
	}
}

if ("serviceWorker" in navigator && globalThis.location.protocol === "https:") {
	navigator.serviceWorker.register("/sw.js").catch(() => undefined);
}
