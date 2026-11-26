import type { Html } from "@effect/ui/html";
import { Match, Option, Schema } from "effect";
import releaseSource from "../../../programs/release.ts?raw";
import { isWaiting, type Outcome, type Snapshot } from "../../../shared/protocol";
import { kilobytes } from "../view/ui";
import { AgentBusy, AgentMessage, type AgentModel } from "./app";

type A = Html.H<AgentMessage>;

const ApproveArgs = Schema.fromJsonString(
	Schema.Struct({
		target: Schema.String,
		account: Schema.String,
		command: Schema.String,
	}),
);

const DeployArgs = Schema.fromJsonString(
	Schema.Struct({
		target: Schema.String,
		account: Schema.String,
	}),
);

const ShippedEntry = Schema.Struct({
	target: Schema.String,
	version: Schema.String,
});

const FinalResult = Schema.fromJsonString(
	Schema.Struct({
		status: Schema.Literals(["shipped", "halted"]),
		at: Schema.optional(Schema.String),
		reason: Schema.optional(Schema.String),
		shipped: Schema.Array(ShippedEntry),
	}),
);

const decodeApprove = Schema.decodeUnknownOption(ApproveArgs);

const decodeDeploy = Schema.decodeUnknownOption(DeployArgs);

const decodeResult = Schema.decodeUnknownOption(FinalResult);

type MachinePhase = "planning" | "preflight" | "approval" | "deploying" | "shipped" | "halted" | "failed";

const phaseFromOutcome = (outcome: Outcome): MachinePhase =>
	Match.value(outcome).pipe(
		Match.tagsExhaustive({
			Waiting: ({ call }) => {
				if (call.name === "check") return "preflight";

				if (call.name === "deploy") return "deploying";

				return "approval";
			},
			Running: () => "preflight" as const,
			Finished: ({ result }) =>
				Option.match(decodeResult(result), {
					onNone: () => "shipped" as const,
					onSome: (parsed) => (parsed.status === "halted" ? ("halted" as const) : ("shipped" as const)),
				}),
			Failed: () => "failed" as const,
		}),
	);

const phaseOf = (model: AgentModel): MachinePhase => {
	if (AgentBusy.is("Starting")(model.busy)) return "planning";

	if (AgentBusy.is("Preflight")(model.busy)) return "preflight";

	if (AgentBusy.is("Deploying")(model.busy)) return "deploying";

	return Option.match(Option.flatMap(model.snapshot, (snapshot) => snapshot.outcome), {
		onNone: () => "planning" as const,
		onSome: phaseFromOutcome,
	});
};

const activeLineOf = (phase: MachinePhase): number | null =>
	Match.value(phase).pipe(
		Match.when("preflight", () => 1),
		Match.when("approval", () => 6),
		Match.when("deploying", () => 14),
		Match.when("halted", () => 12),
		Match.when("shipped", () => 18),
		Match.orElse(() => null),
	);

const completedDeployCount = (snapshot: Option.Option<Snapshot>): number =>
	Option.match(snapshot, {
		onNone: () => 0,
		onSome: (current) => current.steps.filter((step) => isWaiting(step.outcome) && step.outcome.call.name === "deploy").length,
	});

type NodeId = "agent" | "preflight" | "approval" | "deploy" | "done";

const NODES: ReadonlyArray<{ readonly id: NodeId; readonly label: string; readonly sub: string }> = [
	{ id: "agent", label: "Agent", sub: "1 turn" },
	{ id: "preflight", label: "Checks", sub: "read" },
	{ id: "approval", label: "Gate", sub: "paused" },
	{ id: "deploy", label: "Deploy", sub: "write" },
	{ id: "done", label: "Done", sub: "settled" },
];

type NodeStatus = "active" | "done" | "halted" | "idle";

const nodeStatus = (id: NodeId, phase: MachinePhase): NodeStatus =>
	Match.value(id).pipe(
		Match.when("agent", (): NodeStatus => (phase === "planning" ? "active" : "done")),
		Match.when("preflight", (): NodeStatus => {
			if (phase === "preflight") return "active";

			return phase === "planning" ? "idle" : "done";
		}),
		Match.when("approval", (): NodeStatus => {
			if (phase === "approval") return "active";

			if (phase === "deploying" || phase === "shipped") return "done";

			if (phase === "halted") return "halted";

			return "idle";
		}),
		Match.when("deploy", (): NodeStatus => {
			if (phase === "deploying") return "active";

			return phase === "shipped" ? "done" : "idle";
		}),
		Match.when("done", (): NodeStatus => {
			if (phase === "shipped") return "done";

			return phase === "halted" || phase === "failed" ? "halted" : "idle";
		}),
		Match.exhaustive,
	);

const nodeClasses = (status: NodeStatus): string =>
	Match.value(status).pipe(
		Match.when("active", () => "border-[#e59a2e] bg-[#2a2010] text-[#fde68a] shadow-[0_0_0_1px_rgba(229,154,46,0.35)]"),
		Match.when("done", () => "border-[#1f5c3a] bg-[#0e2217] text-[#86efac]"),
		Match.when("halted", () => "border-[#7f1d1d] bg-[#261111] text-[#fca5a5]"),
		Match.when("idle", () => "border-white/10 bg-[#1c1a18] text-[#78716c]"),
		Match.exhaustive,
	);

const statusCaption = (phase: MachinePhase, justKilled: boolean, deployedCount: number): string => {
	if (justKilled) return "isolate wiped · SQLite intact";

	if (deployedCount > 0 && phase === "approval") return `${deployedCount} shipped · paused on next`;

	return Match.value(phase).pipe(
		Match.when("approval", () => "waiting on human"),
		Match.when("shipped", () => "all targets live"),
		Match.when("halted", () => "stopped cleanly by refusal"),
		Match.orElse(() => "running"),
	);
};

const machineStrip = (h: A, phase: MachinePhase, justKilled: boolean, deployedCount: number) =>
	h.div.class("border-b border-white/10 bg-[#141312] px-3.5 py-2.5 sm:px-4").children(
		h.div.class("mb-2 flex items-center justify-between gap-2 font-mono text-[10.5px]").children(
			h.span.class("uppercase tracking-[0.12em] text-[#a09990]").children("Outer State Machine"),
			h.span.class(justKilled ? "text-[#f87171]" : "text-[#a09990]").children(statusCaption(phase, justKilled, deployedCount)),
		),
		h.div.class("grid grid-cols-5 gap-1.5").children(
			...NODES.map((node) => {
				const st = nodeStatus(node.id, phase);
				const doneLabel = node.id === "done" && phase === "halted" ? "Halted" : node.id === "done" && phase === "shipped" ? "Shipped" : node.label;

				return h.div.class(`rounded-md border px-2 py-1.5 text-center transition-colors ${nodeClasses(st)}`).children(
					h.div.class("truncate text-[11px] font-semibold leading-tight").children(doneLabel),
					h.div.class("truncate font-mono text-[9.5px] opacity-75").children(node.sub),
				);
			}),
		),
	);

const CODE_LINES = releaseSource.trimEnd().split("\n").map((line) => line.replaceAll("\t", "  "));

const activeRowClass = (phase: MachinePhase): string =>
	Match.value(phase).pipe(
		Match.when("halted", () => "rounded bg-[#3b1515]/80 text-[#fecaca]"),
		Match.when("shipped", () => "rounded bg-[#113321]/80 text-[#bbf7d0]"),
		Match.orElse(() => "rounded bg-[#33230c]/90 text-[#fef3c7]"),
	);

const codePane = (h: A, activeLine: number | null, phase: MachinePhase) =>
	h.div.class("overflow-x-auto bg-[#0f0e0d] px-3 py-2.5 font-mono text-[11.5px] leading-[1.48] sm:text-[12px]").children(
		...CODE_LINES.map((line, index) => {
			const number = index + 1;
			const isActive = activeLine === number;
			const rowClass = isActive ? activeRowClass(phase) : "text-[#c7c2ba]";
			const marker = isActive ? "▸" : " ";

			return h.div.class(`flex items-baseline gap-2 px-1.5 ${rowClass}`).children(
				h.span.class(`w-3 shrink-0 select-none text-center ${isActive ? "text-[#f5b041]" : "text-transparent"}`).children(marker),
				h.span.class("w-5 shrink-0 select-none text-right text-[#66605a]").children(String(number)),
				h.span.class("whitespace-pre").children(line),
			);
		}),
	);

const approvalPanel = (h: A, args: string, disabled: boolean, justKilled: boolean, snapshot: Snapshot) => {
	const parsed = decodeApprove(args);
	const dead = snapshot.kills[snapshot.kills.length - 1]?.object;
	const kills = snapshot.kills.length;

	return h.div.class("space-y-2.5").children(
		justKilled
			? h.div.class("rounded-md border border-[#7f1d1d] bg-[#2a1212] px-2.5 py-1.5 font-mono text-[11.5px] text-[#fca5a5]").children(
					dead !== undefined
						? `Server #${dead} killed · fresh #${snapshot.current} woke from SQLite. Pick Approve or Refuse to continue on line 6.`
						: `Server killed · fresh #${snapshot.current} woke from SQLite. Pick Approve or Refuse to continue on line 6.`,
				)
			: null,
		Option.match(parsed, {
			onNone: () => h.div.class("font-mono text-[12px] text-[#e7e5e4]").children(`Paused at approve(${args})`),
			onSome: ({ target, account, command }) =>
				h.div.class("space-y-1.5").children(
					h.div.class("flex flex-wrap items-center gap-2 text-[11.5px]").children(
						h.span.class("rounded bg-[#33230c] px-1.5 py-0.5 font-mono font-semibold text-[#fbbf24]").children(`GATE · ${target.toUpperCase()}`),
						h.span.class("font-mono text-[#a09990]").children(`account ${account}`),
						kills > 0 ? h.span.class("font-mono text-[#86efac]").children(`· ${kills} ${kills === 1 ? "kill" : "kills"} survived`) : null,
					),
					h.div.class("overflow-x-auto rounded-md border border-white/10 bg-[#0d0c0b] px-2.5 py-1.5 font-mono text-[11.5px] text-[#f5f3ef]").children(`$ ${command}`),
				),
		}),
		h.div.class("flex flex-wrap items-center gap-2").children(
			h.button
				.attr("type", "button")
				.disabled(disabled)
				.on("click", AgentMessage.ClickedApprove())
				.class("inline-flex h-8.5 items-center rounded-md bg-[#d98a1c] px-3 text-[12.5px] font-semibold text-[#11100e] transition hover:bg-[#e79d33] disabled:opacity-45")
				.children("✓ Approve deploy"),
			h.button
				.attr("type", "button")
				.disabled(disabled)
				.on("click", AgentMessage.ClickedRefuse())
				.class("inline-flex h-8.5 items-center rounded-md border border-[#7f1d1d] bg-[#261111] px-3 text-[12.5px] font-medium text-[#fca5a5] transition hover:bg-[#3a1717] disabled:opacity-45")
				.children("✕ Refuse"),
			h.button
				.attr("type", "button")
				.disabled(disabled)
				.on("click", AgentMessage.ClickedKill())
				.class("ml-auto inline-flex h-8.5 items-center rounded-md border border-white/15 bg-transparent px-2.5 font-mono text-[11.5px] text-[#d6d3d1] transition hover:border-[#f87171]/60 hover:text-[#fca5a5] disabled:opacity-45")
				.children("⚡ Kill server"),
		),
	);
};

const settledPanel = (h: A, result: string, snapshot: Snapshot, disabled: boolean) => {
	const parsed = decodeResult(result);
	const isHalted = Option.exists(parsed, (item) => item.status === "halted");

	return h.div.class("space-y-2.5").children(
		h.div.class("flex flex-wrap items-center justify-between gap-2").children(
			h.span.class(`rounded px-2 py-0.5 font-mono text-[11px] font-semibold ${isHalted ? "bg-[#261111] text-[#fca5a5]" : "bg-[#0e2217] text-[#86efac]"}`).children(
				isHalted ? "HALTED CLEANLY" : "SHIPPED",
			),
			h.span.class("font-mono text-[11px] text-[#a09990]").children(
				`${snapshot.objects} ${snapshot.objects === 1 ? "server" : "servers"} · ${snapshot.kills.length} ${snapshot.kills.length === 1 ? "kill" : "kills"} · 0 extra LLM turns`,
			),
		),
		h.pre.class("overflow-x-auto whitespace-pre-wrap break-words rounded-md border border-white/10 bg-[#0d0c0b] px-2.5 py-2 font-mono text-[11.5px] text-[#e7e5e4]").children(
			Option.match(parsed, { onNone: () => result, onSome: (item) => JSON.stringify(item, null, 2) }),
		),
		h.button
			.attr("type", "button")
			.disabled(disabled)
			.on("click", AgentMessage.ClickedRestart())
			.class("inline-flex h-8.5 items-center rounded-md bg-[#d98a1c] px-3.5 text-[12.5px] font-semibold text-[#11100e] transition hover:bg-[#e79d33] disabled:opacity-45")
			.children("↺ Run agent again"),
	);
};

const outcomeFooter = (h: A, outcome: Outcome, snapshot: Snapshot, model: AgentModel, phase: MachinePhase, disabled: boolean) =>
	Match.value(outcome).pipe(
		Match.tagsExhaustive({
			Waiting: ({ call }) => {
				if (call.name === "approve") return approvalPanel(h, call.args, disabled, model.justKilled, snapshot);

				if (call.name === "deploy") {
					const target = Option.match(decodeDeploy(call.args), { onNone: () => "target", onSome: (d) => d.target });

					return h.div.class("flex items-center justify-between font-mono text-[12px] text-[#fde68a]").children(
						h.span.children(`Deploying ${target} via host write tool...`),
						h.span.class("text-[#86efac]").children("LLM: OFF"),
					);
				}

				return h.div.class("font-mono text-[12px] text-[#a09990]").children(phase === "preflight" ? "Running preflight checks (git status, tests)..." : "Running...");
			},
			Running: () => h.div.class("font-mono text-[12px] text-[#a09990]").children("Running..."),
			Finished: ({ result }) => settledPanel(h, result, snapshot, disabled),
			Failed: ({ reason }) =>
				h.div.class("flex flex-wrap items-center justify-between gap-2").children(
					h.span.class("font-mono text-[12px] text-[#fca5a5]").children(reason),
					h.button
						.attr("type", "button")
						.on("click", AgentMessage.ClickedRestart())
						.class("inline-flex h-8 items-center rounded-md bg-[#d98a1c] px-3 text-[12px] font-semibold text-[#11100e]")
						.children("↺ Restart"),
				),
		}),
	);

const actionFooter = (h: A, model: AgentModel, phase: MachinePhase) => {
	const disabled = !AgentBusy.is("Idle")(model.busy);

	if (Option.isSome(model.error)) {
		return h.div.class("flex flex-wrap items-center justify-between gap-2").children(
			h.span.class("font-mono text-[12px] text-[#fca5a5]").children(model.error.value),
			h.button
				.attr("type", "button")
				.on("click", AgentMessage.ClickedRestart())
				.class("inline-flex h-8 items-center rounded-md bg-[#d98a1c] px-3 text-[12px] font-semibold text-[#11100e]")
				.children("Retry"),
		);
	}

	return Option.match(model.snapshot, {
		onNone: () =>
			h.div.class("flex items-center justify-between font-mono text-[12px] text-[#a09990]").children(
				h.span.children("Agent writing release script on Cloudflare Durable Object..."),
				h.span.class("text-[#fbbf24]").children("1 LLM turn"),
			),
		onSome: (snapshot) =>
			Option.match(snapshot.outcome, {
				onNone: () => h.div.class("font-mono text-[12px] text-[#a09990]").children("Starting Durable Object..."),
				onSome: (outcome) => outcomeFooter(h, outcome, snapshot, model, phase, disabled),
			}),
	});
};

export const agentView = (h: A, model: AgentModel) => {
	const phase = phaseOf(model);
	const activeLine = activeLineOf(phase);
	const llmOff = phase !== "planning";

	const meta = Option.match(model.snapshot, {
		onNone: () => ({ server: "starting", saved: "0 KB" }),
		onSome: (snapshot) => ({ server: `#${snapshot.current}`, saved: kilobytes(snapshot.deltaBytes) }),
	});

	return h.div.class("overflow-hidden rounded-xl border border-[#2a2724] bg-[#161514] text-[#f5f3ef] shadow-[0_14px_40px_rgba(24,22,19,0.16)]").children(
		h.div.class("flex flex-wrap items-center gap-2 border-b border-white/10 bg-[#1c1a18] px-3.5 py-2.5 font-mono text-[11px] sm:px-4").children(
			h.span.class("font-semibold text-[#f5f3ef]").children("release-agent.js"),
			h.span
				.class(
					llmOff
						? "rounded-full border border-[#1f5c3a] bg-[#0e2217] px-2 py-0.5 text-[10.5px] font-medium text-[#86efac]"
						: "rounded-full border border-[#8a5a10] bg-[#2a2010] px-2 py-0.5 text-[10.5px] font-medium text-[#fde68a]",
				)
				.children(llmOff ? "LLM: OFF · $0" : "LLM: 1 TURN"),
			h.span.class("ml-auto text-[#a09990]").children(`DO ${meta.server} · ${meta.saved}`),
		),
		machineStrip(h, phase, model.justKilled, completedDeployCount(model.snapshot)),
		codePane(h, activeLine, phase),
		h.div.class("border-t border-white/10 bg-[#181614] px-3.5 py-3 sm:px-4").children(actionFooter(h, model, phase)),
	);
};
