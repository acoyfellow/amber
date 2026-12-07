let shipped = 0;

for (const target of ["staging", "prod"]) {
	const ok = await tool("approve", { target });
	if (ok) shipped++;
}

return { shipped };
