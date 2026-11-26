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

const syncPeek = () => {
	const peek = document.querySelector<HTMLElement>(".peek");

	if (peek === null) return;

	const rect = peek.getBoundingClientRect();
	const view = window.innerHeight;
	const progress = Math.min(1, Math.max(0, (view - rect.bottom + 40) / (rect.height + 40)));
	const end = window.innerHeight + window.scrollY >= document.documentElement.scrollHeight - 4;
	peek.style.setProperty("--peek", String(end ? 1 : progress));
	peek.classList.toggle("settled", end);
};

window.addEventListener("scroll", syncPeek, { passive: true });

window.addEventListener("resize", syncPeek);

requestAnimationFrame(syncPeek);
