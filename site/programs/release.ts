const checks = await tool("check", { run: ["git status", "npm test"] });
const targets = checks.targets.filter((t) => t.changed);
const shipped = [];

for (const t of targets) {
	const gate = await tool("approve", {
		target: t.name,
		account: t.account,
		command: t.command,
	});
	if (!gate.approved) {
		return { status: "halted", at: t.name, reason: gate.reason, shipped };
	}
	const live = await tool("deploy", { target: t.name, account: t.account });
	shipped.push({ target: t.name, version: live.version });
}

return { status: "shipped", shipped };
