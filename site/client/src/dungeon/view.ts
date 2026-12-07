import type { Html } from "@effect/ui/html";
import { Match, Option, Schema } from "effect";
import { isLive, type Outcome, type Snapshot } from "../../../shared/protocol";
import { code, kilobytes } from "../view/ui";
import { DUNGEON_CODE, DungeonBusy, DungeonMessage, type DungeonModel } from "./app";
import { dungeonDataUri, parseDungeonState, TITLE_STATE } from "./art";

type D = Html.H<DungeonMessage>;

const Choice = Schema.Struct({ text: Schema.String, options: Schema.Array(Schema.String) });

const decodeChoice = Schema.decodeUnknownOption(Schema.fromJsonString(Choice));

const isIdle = (busy: DungeonBusy): boolean => DungeonBusy.is("Idle")(busy);

const logsOf = (snapshot: Option.Option<Snapshot>): ReadonlyArray<string> =>
	Option.match(snapshot, { onNone: () => [], onSome: (current) => current.steps.flatMap((step) => step.logs) });

const promptOf = (outcome: Option.Option<Outcome>): Option.Option<string> =>
	Option.flatMap(outcome, (current) =>
		Match.value(current).pipe(
			Match.tagsExhaustive({
				Waiting: ({ call }) => Option.map(decodeChoice(call.args), (choice) => choice.text),
				Running: () => Option.none(),
				Finished: () => Option.none(),
				Failed: () => Option.none(),
			}),
		),
	);

const finishedOf = (outcome: Option.Option<Outcome>): Option.Option<string> =>
	Option.flatMap(outcome, (current) =>
		Match.value(current).pipe(
			Match.tagsExhaustive({
				Finished: ({ result }) => Option.some(result),
				Waiting: () => Option.none(),
				Running: () => Option.none(),
				Failed: () => Option.none(),
			}),
		),
	);

const sceneState = (model: DungeonModel) =>
	Option.match(model.snapshot, {
		onNone: () => TITLE_STATE,
		onSome: (snapshot) => parseDungeonState(logsOf(model.snapshot), promptOf(snapshot.outcome), snapshot.kills.length, snapshot.objects, finishedOf(snapshot.outcome)),
	});

const statusLine = (model: DungeonModel): string =>
	Option.match(model.snapshot, {
		onNone: () => "Ready · live Cloudflare server",
		onSome: (snapshot) => {
			const bytes = snapshot.deltaBytes > 0 ? `${kilobytes(snapshot.deltaBytes)} saved` : "done";
			const kills = snapshot.kills.length > 0 ? ` · ${snapshot.kills.length} ${snapshot.kills.length === 1 ? "kill" : "kills"}` : "";

			return `Server #${snapshot.objects} · ${bytes}${kills}`;
		},
	});

const titleOverlay = (h: D, busy: DungeonBusy) =>
	h.div.class("border-t-2 border-[#2e2620] bg-[#14110f] px-4 py-4 font-mono").children(
		h.p.class("text-[13px] leading-relaxed text-[#e7e5e4]").children("This 5-floor dungeon is one plain while loop. Every choice freezes the game and saves it. Hit Kill server mid-fight—your next move resumes on a brand-new server."),
		h.div.class("mt-3 flex flex-wrap items-center gap-3").children(
			h.button
				.attr("type", "button")
				.disabled(!isIdle(busy))
				.class("inline-flex min-h-[44px] cursor-pointer items-center gap-2 rounded border-2 border-[#f59e0b] bg-[#451a03] px-4 py-2 font-mono text-[13.5px] font-semibold tracking-wide text-[#fef3c7] transition-colors hover:bg-[#78350f] active:scale-[0.99] disabled:opacity-50")
				.on("click", DungeonMessage.ClickedPlay())
				.children(DungeonBusy.is("Starting")(busy) ? "BOOTING DO…" : "▶ START GAME"),
			h.span.class("text-[12px] text-[#a8a29e]").children("Kill the server mid-fight. The loop never notices."),
		),
	);

const activeDialog = (h: D, model: DungeonModel, snapshot: Snapshot) => {
	const recentLogs = logsOf(model.snapshot).slice(-2);
	const disabled = !isIdle(model.busy);

	return Option.match(snapshot.outcome, {
		onNone: () => titleOverlay(h, model.busy),
		onSome: (outcome) =>
			Match.value(outcome).pipe(
				Match.tagsExhaustive({
					Waiting: ({ call }) =>
						Option.match(decodeChoice(call.args), {
							onNone: () => h.div.class("border-t-2 border-[#2e2620] bg-[#14110f] px-4 py-3 font-mono text-[12.5px] text-[#a8a29e]").children(`Waiting on ${call.name}…`),
							onSome: ({ text, options }) =>
								h.div.class("border-t-2 border-[#2e2620] bg-[#14110f] px-3.5 py-3 font-mono sm:px-4").children(
									model.justKilled &&
										h.p.class("mb-2 rounded border border-[#92400e] bg-[#451a03]/80 px-2.5 py-1 text-[11.5px] text-[#fcd34d]").children(
											`✕ Server killed! Memory is gone, save file (${kilobytes(snapshot.deltaBytes)}) is safe. Pick your next move to resume on a new server.`,
										),
									recentLogs.length > 0 &&
										h.div.class("mb-2 space-y-0.5 text-[12px] text-[#a8a29e]").children(recentLogs.map((line) => h.p.children(`› ${line}`))),
									h.p.class("text-[13.5px] font-medium text-[#fafaf9]").children(text),
									h.div.class("mt-3 grid grid-cols-1 gap-2 sm:flex sm:flex-wrap").children(
										options.map((option, index) =>
											h.button
												.attr("type", "button")
												.disabled(disabled)
												.class(
													"inline-flex min-h-[44px] cursor-pointer items-center gap-2 rounded border px-3.5 py-2 text-left font-mono text-[13px] font-medium transition-colors active:scale-[0.99] disabled:opacity-45",
													index === 0
														? "border-[#f59e0b] bg-[#451a03] text-[#fef3c7] hover:bg-[#78350f]"
														: "border-[#3f352e] bg-[#1e1916] text-[#e7e5e4] hover:border-[#78716c] hover:bg-[#29221d]",
												)
												.on("click", DungeonMessage.PickedOption({ index }))
												.children(h.span.class("text-[#f59e0b]").children("▸"), option),
										),
									),
								),
						}),
					Running: () => h.div.class("border-t-2 border-[#2e2620] bg-[#14110f] px-4 py-4 font-mono text-[13px] text-[#fcd34d]").children("Running slice…"),
					Finished: () => {
						const endLine = recentLogs.at(-1) ?? "Game over.";

						const survived =
							snapshot.kills.length > 0
								? `Survived ${snapshot.kills.length} server ${snapshot.kills.length === 1 ? "kill" : "kills"} across ${snapshot.objects} Durable Objects.`
								: "Try killing the server mid-run next time!";

						return h.div.class("border-t-2 border-[#2e2620] bg-[#14110f] px-4 py-4 font-mono").children(
							h.p.class("text-[14px] font-semibold text-[#fef3c7]").children(endLine),
							h.p.class("mt-1 text-[12px] text-[#fbbf24]").children(survived),
							h.div.class("mt-3").children(
								h.button
									.attr("type", "button")
									.disabled(disabled)
									.class("inline-flex min-h-[44px] cursor-pointer items-center gap-2 rounded border-2 border-[#f59e0b] bg-[#451a03] px-4 py-2 font-mono text-[13px] font-semibold text-[#fef3c7] hover:bg-[#78350f] disabled:opacity-50")
									.on("click", DungeonMessage.ClickedPlay())
									.children("↻ PLAY AGAIN"),
							),
						);
					},
					Failed: ({ reason }) =>
						h.div.class("border-t-2 border-[#2e2620] bg-[#14110f] px-4 py-3 font-mono text-[12.5px] text-[#fca5a5]").children(
							h.p.children(reason),
							h.button
								.attr("type", "button")
								.class("mt-2 inline-flex min-h-[40px] cursor-pointer items-center rounded border border-[#7f1d1d] bg-[#450a0a] px-3 py-1.5 text-[12.5px] text-[#fecaca]")
								.on("click", DungeonMessage.ClickedPlay())
								.children("↻ TRY AGAIN"),
						),
				}),
			),
	});
};

export const dungeonView = (h: D, model: DungeonModel) => {
	const state = sceneState(model);
	const canKill = Option.exists(Option.flatMap(model.snapshot, (snapshot) => snapshot.outcome), isLive) && isIdle(model.busy);

	return h.div.class("w-full").children(
		h.div.class("overflow-hidden rounded-2xl border-2 border-[#2e2620] bg-[#0f0d0c] shadow-[0_12px_32px_rgba(0,0,0,0.22)]").children(
			h.div.class("relative bg-[#0f0d0c]").children(
				h.img
					.attrs({
						src: dungeonDataUri(state),
						alt: `Floor ${state.floor} dungeon scene: ${state.scene}, ${state.hp} of ${state.maxHp} hp, ${state.gold} gold`,
						width: "320",
						height: "152",
					})
					.class("block w-full select-none [image-rendering:pixelated]"),
				DungeonBusy.is("Killing")(model.busy) &&
					h.div.class("absolute inset-0 flex items-center justify-center bg-[#450a0a]/80 font-mono text-[13px] font-semibold tracking-wider text-[#fecaca]").children(
						"✕ KILLING SERVER…",
					),
			),
			Option.match(model.snapshot, {
				onNone: () => titleOverlay(h, model.busy),
				onSome: (snapshot) => activeDialog(h, model, snapshot),
			}),
			Option.match(model.error, {
				onNone: () => null,
				onSome: (message) => h.p.attr("role", "alert").class("border-t border-[#450a0a] bg-[#2a0a0a] px-4 py-2 font-mono text-[12px] text-[#fca5a5]").children(message),
			}),
			h.div.class("flex flex-wrap items-center justify-between gap-2 border-t border-[#26201c] bg-[#181412] px-3.5 py-2 font-mono text-[11.5px] text-[#a8a29e]").children(
				h.span.class("flex items-center gap-2").children(
					h.i.attr("aria-hidden", "true").class("size-2 rounded-full", canKill ? "bg-[#f59e0b]" : "bg-[#57534e]"),
					statusLine(model),
				),
				h.div.class("flex items-center gap-2").children(
					h.button
						.attr("type", "button")
						.attr("title", "Calls ctx.abort() on the Durable Object")
						.disabled(!canKill)
						.class("inline-flex min-h-[34px] cursor-pointer items-center gap-1.5 rounded border border-[#7f1d1d] bg-[#2c0b0e] px-2.5 py-1 text-[11.5px] font-medium text-[#fca5a5] transition-colors hover:bg-[#450a0a] disabled:cursor-not-allowed disabled:opacity-35")
						.on("click", DungeonMessage.ClickedKill())
						.children("✕ Kill server"),
					h.button
						.attr("type", "button")
						.class("inline-flex min-h-[34px] cursor-pointer items-center rounded border border-[#3f352e] bg-[#221d1a] px-2.5 py-1 text-[11.5px] text-[#d6d3d1] transition-colors hover:border-[#78716c]")
						.on("click", DungeonMessage.ToggledCode())
						.children(model.showCode ? "Hide loop" : "</> View loop"),
				),
			),
		),
		model.showCode && h.div.class("mt-3").children(code(h, DUNGEON_CODE)),
	);
};
