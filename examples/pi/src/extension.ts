import { homedir } from "node:os";
import { join } from "node:path";
import type { ExtensionAPI, ExtensionContext } from "@earendil-works/pi-coding-agent";
import { Type } from "typebox";
import { approve, type Config, type Report, refuse, respond, resume, start, status, wake } from "./runner.ts";
import { listScripts } from "./storage.ts";
import { TOOL_GUIDE } from "./tools.ts";

const ROOT = process.env.AMBER_PI_ROOT ?? join(homedir(), ".amber-pi", "scripts");

const configFor = (cwd: string): Config => ({ root: ROOT, cwd });

const APPROVE = "Approve";

const REFUSE = "Refuse";

const LATER = "Leave it paused";

const lastSteps = (report: Report, count: number) =>
	report.steps.slice(-count).map((step) => ({ step: step.step, tool: step.name, kind: step.kind, args: step.args, line: step.line }));

const summary = (report: Report): string => {
	const base = { id: report.id, state: report.state, steps: report.steps.length, recent: lastSteps(report, 4) };
	if (report.state === "finished") return JSON.stringify({ ...base, result: report.result }, null, 2);
	if (report.state === "failed") return JSON.stringify({ ...base, error: report.error, message: report.message, line: report.line }, null, 2);
	if (report.state === "sleeping") {
		const left = Math.max(0, Math.ceil((report.wakeAt - Date.now()) / 1000));
		return JSON.stringify({ ...base, note: report.note, secondsLeft: left, wakeAt: new Date(report.wakeAt).toISOString(), line: report.line, next: `Sleeping on disk (${left}s left). Will wake automatically, or run /amber resume ${report.id} now.` }, null, 2);
	}
	if (report.state === "needs_approval") return JSON.stringify({ ...base, command: report.command, cwd: report.cwd, why: report.why, line: report.line, next: `Paused on guarded command. Approve with /amber approve ${report.id} or refuse with /amber refuse ${report.id} <reason>.` }, null, 2);
	return JSON.stringify({ ...base, question: report.question, options: report.options, next: `Paused. Answer with /amber answer ${report.id} <text>.` }, null, 2);
};

const askUser = async (ctx: ExtensionContext, config: Config, first: Report): Promise<Report> => {
	let report = first;
	while (ctx.hasUI && (report.state === "needs_approval" || report.state === "needs_answer")) {
		if (report.state === "needs_approval") {
			const title = `amber ${report.id} guard tripped (line ${report.line ?? "?"}): ${report.why || "confirm command"}`;
			const choice = await ctx.ui.select(`${title}\n\n  ${report.command}\n  in ${report.cwd}`, [APPROVE, REFUSE, LATER]);
			if (choice === APPROVE) report = await approve(config, report.id);
			else if (choice === REFUSE) report = await refuse(config, report.id, (await ctx.ui.input("Why refuse? (the script sees this)", "")) ?? "refused");
			else return report;
		} else {
			const options = report.options;
			const answer = options.length > 0 ? await ctx.ui.select(report.question, [...options, LATER]) : await ctx.ui.input(report.question, "");
			if (answer === undefined || answer === LATER) return report;
			report = await respond(config, report.id, answer);
		}
	}
	return report;
};

const textResult = (text: string, report: Report) => ({ content: [{ type: "text" as const, text }], details: { id: report.id, state: report.state } });

export default function amberPi(pi: ExtensionAPI) {
	const timers = new Map<string, ReturnType<typeof setTimeout>>();

	const scheduleSleep = (config: Config, report: Report): void => {
		const existing = timers.get(report.id);
		if (existing !== undefined) {
			clearTimeout(existing);
			timers.delete(report.id);
		}
		if (report.state !== "sleeping") return;
		const delay = Math.max(0, report.wakeAt - Date.now());
		const timer = setTimeout(async () => {
			timers.delete(report.id);
			try {
				const next = await wake(config, report.id);
				scheduleSleep(config, next);
				if (next.state !== "sleeping") {
					pi.sendMessage({ customType: "amber", content: `amber script ${next.id} woke up:\n${summary(next)}`, display: true }, { triggerTurn: true });
				}
			} catch {}
		}, delay);
		timer.unref?.();
		timers.set(report.id, timer);
	};

	pi.registerTool({
		name: "amber_run",
		label: "amber run",
		description: `Run a durable JavaScript script that checkpoints to disk, can sleep in the background without blocking Pi, and pauses ONLY for real decisions or dangerous-command guards. Prefer tool("run") over tool("change") so normal commands run silently without nagging.\n\n${TOOL_GUIDE}\n\nResult states: finished, failed (with line), sleeping (auto-wakes), needs_approval, needs_answer.`,
		parameters: Type.Object({ source: Type.String({ description: "The script" }), id: Type.Optional(Type.String({ description: "Optional name, letters, digits and dashes" })) }),
		async execute(_id, params, _signal, _update, ctx) {
			const config = configFor(ctx.cwd);
			const report = await askUser(ctx, config, await start(config, params.source, params.id));
			scheduleSleep(config, report);
			return textResult(summary(report), report);
		},
	});

	pi.registerTool({
		name: "amber_status",
		label: "amber status",
		description: "Show an amber script's state: finished, failed, sleeping, or waiting, with recent steps. Without an id, list scripts.",
		parameters: Type.Object({ id: Type.Optional(Type.String()) }),
		async execute(_id, params, _signal, _update, ctx) {
			const config = configFor(ctx.cwd);
			if (params.id === undefined) {
				const ids = listScripts(ROOT).slice(-20);
				const rows = await Promise.all(
					ids.map(async (id) => {
						const r = await status(config, id);
						if (r.state === "sleeping") return `${id}  sleeping (${Math.max(0, Math.ceil((r.wakeAt - Date.now()) / 1000))}s left)  ${r.note}`;
						return `${id}  ${r.state}`;
					}),
				);
				return { content: [{ type: "text" as const, text: rows.join("\n") || "no scripts" }], details: undefined };
			}
			const report = await status(config, params.id);
			return textResult(summary(report), report);
		},
	});

	pi.registerCommand("amber", {
		description: "amber scripts: /amber, /amber list, /amber resume <id>, /amber approve <id>, /amber refuse <id> <reason>, /amber answer <id> <text>",
		handler: async (input, ctx) => {
			const [verb = "", id = "", ...rest] = input.trim().split(/\s+/);
			const config = configFor(ctx.cwd);
			if (verb === "list") {
				const ids = listScripts(ROOT).slice(-15);
				const rows = await Promise.all(ids.map(async (name) => `${name}  ${(await status(config, name)).state}`));
				ctx.ui.notify(rows.join("\n") || "No amber scripts.", "info");
				return;
			}
			const decide = async (): Promise<Report | undefined> => {
				if (verb === "resume") return resume(config, id);
				if (verb === "approve") return approve(config, id);
				if (verb === "refuse") return refuse(config, id, rest.join(" "));
				if (verb === "answer") return respond(config, id, rest.join(" "));
				return undefined;
			};
			const decided = await decide();
			if (decided === undefined) {
				const active = [];
				for (const name of listScripts(ROOT)) {
					const r = await status(config, name);
					if (r.state === "needs_approval" || r.state === "needs_answer" || r.state === "sleeping") active.push(r);
				}
				if (active.length === 0) return ctx.ui.notify("No amber scripts are waiting or sleeping.", "info");
				const picked = active[active.length - 1]!;
				const next = picked.state === "sleeping" ? await wake(config, picked.id) : picked;
				const report = await askUser(ctx, config, next);
				scheduleSleep(config, report);
				pi.sendMessage({ customType: "amber", content: `amber script update:\n${summary(report)}`, display: true }, { triggerTurn: true });
				return;
			}
			const report = await askUser(ctx, config, decided);
			scheduleSleep(config, report);
			pi.sendMessage({ customType: "amber", content: `amber script update:\n${summary(report)}`, display: true }, { triggerTurn: true });
		},
	});
}
