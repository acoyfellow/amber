import { homedir } from "node:os";
import { join } from "node:path";
import type { ExtensionAPI, ExtensionContext } from "@earendil-works/pi-coding-agent";
import { Type } from "typebox";
import { approve, type Config, type Report, refuse, respond, start, status } from "./runner.ts";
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
	if (report.state === "needs_approval") return JSON.stringify({ ...base, command: report.command, cwd: report.cwd, why: report.why, line: report.line, next: `Paused. The user approves with /amber approve ${report.id} or refuses with /amber refuse ${report.id} <reason>.` }, null, 2);
	return JSON.stringify({ ...base, question: report.question, options: report.options, next: `Paused. The user answers with /amber answer ${report.id} <text>.` }, null, 2);
};

const askUser = async (ctx: ExtensionContext, config: Config, first: Report): Promise<Report> => {
	let report = first;
	while (ctx.hasUI && (report.state === "needs_approval" || report.state === "needs_answer")) {
		if (report.state === "needs_approval") {
			const title = `amber ${report.id} wants to run (line ${report.line ?? "?"}): ${report.why}`;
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
	pi.registerTool({
		name: "amber_run",
		label: "amber run",
		description: `Run a JavaScript script that can pause and resume. Use it for multi-step work that includes a change needing the user's approval (commit, push, deploy, delete), or a question for the user mid-way. The script pauses at that line, the user decides, and it continues from the same line with every earlier step kept; a pause survives the session ending. Plain JavaScript, synchronous-looking: tool() returns values directly, no await.\n\n${TOOL_GUIDE}\n\nResult states: finished, failed (with line), needs_approval, needs_answer. When paused, tell the user what it is waiting for; do not try to approve it yourself.`,
		parameters: Type.Object({ source: Type.String({ description: "The script" }), id: Type.Optional(Type.String({ description: "Optional name, letters, digits and dashes" })) }),
		async execute(_id, params, _signal, _update, ctx) {
			const config = configFor(ctx.cwd);
			const report = await askUser(ctx, config, await start(config, params.source, params.id));
			return textResult(summary(report), report);
		},
	});

	pi.registerTool({
		name: "amber_status",
		label: "amber status",
		description: "Show an amber script's state: finished, failed, or what it is waiting for, with its recent steps. Without an id, list scripts.",
		parameters: Type.Object({ id: Type.Optional(Type.String()) }),
		async execute(_id, params, _signal, _update, ctx) {
			const config = configFor(ctx.cwd);
			if (params.id === undefined) {
				const ids = listScripts(ROOT).slice(-20);
				const rows = await Promise.all(ids.map(async (id) => `${id}  ${(await status(config, id)).state}`));
				return { content: [{ type: "text" as const, text: rows.join("\n") || "no scripts" }], details: undefined };
			}
			const report = await status(config, params.id);
			return textResult(summary(report), report);
		},
	});

	pi.registerCommand("amber", {
		description: "amber scripts: /amber, /amber approve <id>, /amber refuse <id> <reason>, /amber answer <id> <text>",
		handler: async (input, ctx) => {
			const [verb = "", id = "", ...rest] = input.trim().split(/\s+/);
			const config = configFor(ctx.cwd);
			const decide = async (): Promise<Report | undefined> => {
				if (verb === "approve") return approve(config, id);
				if (verb === "refuse") return refuse(config, id, rest.join(" "));
				if (verb === "answer") return respond(config, id, rest.join(" "));
				return undefined;
			};
			const decided = await decide();
			if (decided === undefined) {
				const waiting = [];
				for (const name of listScripts(ROOT)) {
					const report = await status(config, name);
					if (report.state === "needs_approval" || report.state === "needs_answer") waiting.push(report);
				}
				if (waiting.length === 0) return ctx.ui.notify("No amber scripts are waiting.", "info");
				const report = await askUser(ctx, config, waiting[waiting.length - 1]!);
				pi.sendMessage({ customType: "amber", content: `amber script update:\n${summary(report)}`, display: true }, { triggerTurn: true });
				return;
			}
			const report = await askUser(ctx, config, decided);
			pi.sendMessage({ customType: "amber", content: `amber script update:\n${summary(report)}`, display: true }, { triggerTurn: true });
		},
	});
}
