import type { Html } from "@effect/ui/html";
import { Match, Option, Schema } from "effect";
import releaseSource from "../../../programs/release.ts?raw";
import { type Outcome, type Snapshot } from "../../../shared/protocol";
import { kilobytes } from "../view/ui";
import { AgentBusy, AgentMessage, type AgentModel } from "./app";

type A = Html.H<AgentMessage>;

const ApproveArgs = Schema.fromJsonString(Schema.Struct({ target: Schema.String }));

const decodeApprove = Schema.decodeUnknownOption(ApproveArgs);

const CODE_LINES = releaseSource
	.trimEnd()
	.split("\n")
	.map((line) => line.replaceAll("\t", "  "));

const shippedSoFar = (snapshot: Option.Option<Snapshot>): number =>
	Option.match(snapshot, {
		onNone: () => 0,
		onSome: (current) => current.steps.filter((step) => Option.exists(step.answer, (answer) => answer === "true")).length,
	});

const activeLineOf = (outcome: Option.Option<Outcome>): number | null =>
	Option.match(outcome, {
		onNone: () => null,
		onSome: (current) =>
			Match.value(current).pipe(
				Match.tagsExhaustive({
					Waiting: () => 4,
					Running: () => 3,
					Finished: () => 8,
					Failed: () => null,
				}),
			),
	});

const isDoneOutcome = (outcome: Option.Option<Outcome>): boolean =>
	Option.exists(outcome, (current) =>
		Match.value(current).pipe(
			Match.tag("Finished", () => true),
			Match.orElse(() => false),
		),
	);

const statusPill = (h: A, outcome: Option.Option<Outcome>, justKilled: boolean) => {
	if (justKilled) {
		return h.span.class("inline-flex items-center gap-1.5 rounded-full border border-[#7f1d1d] bg-[#2a1212] px-2.5 py-0.5 text-[11px] font-medium text-[#fca5a5]").children(
			h.span.class("h-1.5 w-1.5 rounded-full bg-[#f87171]"),
			"Server killed · still on line 4",
		);
	}

	return Option.match(outcome, {
		onNone: () =>
			h.span.class("inline-flex items-center gap-1.5 rounded-full border border-white/10 bg-white/5 px-2.5 py-0.5 text-[11px] text-[#a09990]").children("Starting..."),
		onSome: (current) =>
			Match.value(current).pipe(
				Match.tagsExhaustive({
					Waiting: () =>
						h.span.class("inline-flex items-center gap-1.5 rounded-full border border-[#8a5a10] bg-[#2a2010] px-2.5 py-0.5 text-[11px] font-medium text-[#fde68a]").children(
							h.span.class("h-1.5 w-1.5 rounded-full bg-[#fbbf24]"),
							"Paused on line 4",
						),
					Running: () =>
						h.span.class("inline-flex items-center gap-1.5 rounded-full border border-white/10 bg-white/5 px-2.5 py-0.5 text-[11px] text-[#d6d3d1]").children("Running..."),
					Finished: () =>
						h.span.class("inline-flex items-center gap-1.5 rounded-full border border-[#1f5c3a] bg-[#0e2217] px-2.5 py-0.5 text-[11px] font-medium text-[#86efac]").children(
							h.span.class("h-1.5 w-1.5 rounded-full bg-[#4ade80]"),
							"Finished",
						),
					Failed: () =>
						h.span.class("inline-flex items-center gap-1.5 rounded-full border border-[#7f1d1d] bg-[#2a1212] px-2.5 py-0.5 text-[11px] font-medium text-[#fca5a5]").children("Failed"),
				}),
			),
	});
};

const codePane = (h: A, activeLine: number | null, done: boolean, shipped: number, currentTarget: Option.Option<string>) =>
	h.div.class("overflow-x-auto bg-[#0f0e0d] px-4 py-5 font-mono text-[13px] leading-[1.75] sm:px-5 sm:text-[13.5px]").children(
		...CODE_LINES.map((line, index) => {
			const number = index + 1;
			const isActive = activeLine === number;
			const rowClass = isActive ? (done ? "rounded bg-[#113321]/85 text-[#bbf7d0]" : "rounded bg-[#33230c]/90 text-[#fef3c7]") : "text-[#d6d3d1]";

			const annotation =
				number === 1
					? `shipped = ${shipped}`
					: number === 4 && Option.isSome(currentTarget)
						? `target = "${currentTarget.value}"`
						: null;

			return h.div.class(`flex items-baseline gap-3 px-2 ${rowClass}`).children(
				h.span.class(`w-3 shrink-0 select-none text-center ${isActive ? (done ? "text-[#4ade80]" : "text-[#fbbf24]") : "text-transparent"}`).children("▸"),
				h.span.class("w-4 shrink-0 select-none text-right text-[#66605a]").children(String(number)),
				h.span.class("whitespace-pre").children(line),
				annotation !== null ? h.span.class("ml-auto shrink-0 whitespace-nowrap pl-4 text-[11.5px] text-[#a09990]").children(annotation) : null,
			);
		}),
	);

const waitingFooter = (h: A, args: string, snapshot: Snapshot, disabled: boolean, justKilled: boolean) => {
	const target = Option.match(decodeApprove(args), { onNone: () => "next step", onSome: (parsed) => parsed.target });
	const dead = snapshot.kills[snapshot.kills.length - 1]?.object;

	return h.div.class("space-y-3").children(
		justKilled
			? h.p.class("rounded-md border border-[#7f1d1d] bg-[#2a1212] px-3 py-2 font-mono text-[12px] text-[#fca5a5]").children(
					dead !== undefined
						? `Server #${dead} killed. Fresh #${snapshot.current} restored from SQLite — still paused on "${target}".`
						: `Server killed. Fresh #${snapshot.current} restored from SQLite — still paused on "${target}".`,
				)
			: null,
		h.div.class("flex flex-wrap items-center gap-2.5").children(
			h.span.class("mr-auto text-[14px] font-medium text-[#f5f3ef]").children(`Approve "${target}"?`),
			h.button
				.attr("type", "button")
				.disabled(disabled)
				.on("click", AgentMessage.ClickedYes())
				.class("inline-flex h-9 items-center rounded-md bg-[#d98a1c] px-4 text-[13px] font-semibold text-[#11100e] transition hover:bg-[#e79d33] disabled:opacity-45")
				.children("Yes"),
			h.button
				.attr("type", "button")
				.disabled(disabled)
				.on("click", AgentMessage.ClickedNo())
				.class("inline-flex h-9 items-center rounded-md border border-white/15 bg-white/5 px-4 text-[13px] font-medium text-[#f5f3ef] transition hover:bg-white/10 disabled:opacity-45")
				.children("No"),
			h.button
				.attr("type", "button")
				.disabled(disabled)
				.on("click", AgentMessage.ClickedKill())
				.class("inline-flex h-9 items-center rounded-md border border-[#7f1d1d] bg-[#261111] px-3 font-mono text-[12px] text-[#fca5a5] transition hover:bg-[#3a1717] disabled:opacity-45")
				.children("Kill server"),
		),
	);
};

const finishedFooter = (h: A, result: string, snapshot: Snapshot, disabled: boolean) =>
	h.div.class("flex flex-wrap items-center gap-3").children(
		h.div.class("mr-auto").children(
			h.div.class("font-mono text-[13px] text-[#86efac]").children(`Returned ${result}`),
			h.div.class("mt-0.5 font-mono text-[11.5px] text-[#a09990]").children(
				`${snapshot.objects} ${snapshot.objects === 1 ? "server" : "servers"} · ${snapshot.kills.length} ${snapshot.kills.length === 1 ? "kill" : "kills"} · never re-ran line 1`,
			),
		),
		h.button
			.attr("type", "button")
			.disabled(disabled)
			.on("click", AgentMessage.ClickedRestart())
			.class("inline-flex h-9 items-center rounded-md bg-[#d98a1c] px-4 text-[13px] font-semibold text-[#11100e] transition hover:bg-[#e79d33] disabled:opacity-45")
			.children("Run again"),
	);

const footerFor = (h: A, model: AgentModel) => {
	const disabled = !AgentBusy.is("Idle")(model.busy);

	if (Option.isSome(model.error)) {
		return h.div.class("flex items-center justify-between gap-3").children(
			h.span.class("font-mono text-[12px] text-[#fca5a5]").children(model.error.value),
			h.button
				.attr("type", "button")
				.on("click", AgentMessage.ClickedRestart())
				.class("inline-flex h-8 items-center rounded-md bg-[#d98a1c] px-3 text-[12px] font-semibold text-[#11100e]")
				.children("Retry"),
		);
	}

	return Option.match(model.snapshot, {
		onNone: () => h.span.class("font-mono text-[12.5px] text-[#a09990]").children("Starting live Cloudflare Durable Object..."),
		onSome: (snapshot) =>
			Option.match(snapshot.outcome, {
				onNone: () => h.span.class("font-mono text-[12.5px] text-[#a09990]").children("Starting..."),
				onSome: (outcome) =>
					Match.value(outcome).pipe(
						Match.tagsExhaustive({
							Waiting: ({ call }) => waitingFooter(h, call.args, snapshot, disabled, model.justKilled),
							Running: () => h.span.class("font-mono text-[12.5px] text-[#a09990]").children("Running..."),
							Finished: ({ result }) => finishedFooter(h, result, snapshot, disabled),
							Failed: ({ reason }) =>
								h.div.class("flex items-center justify-between gap-3").children(
									h.span.class("font-mono text-[12px] text-[#fca5a5]").children(reason),
									h.button
										.attr("type", "button")
										.on("click", AgentMessage.ClickedRestart())
										.class("inline-flex h-8 items-center rounded-md bg-[#d98a1c] px-3 text-[12px] font-semibold text-[#11100e]")
										.children("Restart"),
								),
						}),
					),
			}),
	});
};

export const agentView = (h: A, model: AgentModel) => {
	const outcome = Option.flatMap(model.snapshot, (snapshot) => snapshot.outcome);

	const currentTarget = Option.flatMap(outcome, (current) =>
		Match.value(current).pipe(
			Match.tag("Waiting", ({ call }) => Option.map(decodeApprove(call.args), (parsed) => parsed.target)),
			Match.orElse(() => Option.none<string>()),
		),
	);

	const meta = Option.match(model.snapshot, {
		onNone: () => "live DO",
		onSome: (snapshot) => `DO #${snapshot.current} · ${kilobytes(snapshot.deltaBytes)}`,
	});

	return h.div.class("overflow-hidden rounded-xl border border-[#2a2724] bg-[#161514] text-[#f5f3ef] shadow-[0_14px_40px_rgba(24,22,19,0.16)]").children(
		h.div.class("flex flex-wrap items-center gap-2 border-b border-white/10 bg-[#1c1a18] px-4 py-3 font-mono text-[11.5px]").children(
			statusPill(h, outcome, model.justKilled),
			h.span.class("ml-auto text-[#a09990]").children(meta),
		),
		codePane(h, activeLineOf(outcome), isDoneOutcome(outcome), shippedSoFar(model.snapshot), currentTarget),
		h.div.class("border-t border-white/10 bg-[#181614] px-4 py-3.5").children(footerFor(h, model)),
	);
};
