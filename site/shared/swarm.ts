import { Schema } from "effect";

export const SWARM_PATH = "/api/swarm";

export const QUICK_AGENT = `const note = tool("note", {});
const text = note.toLowerCase();
let label = "normal";
let sure = false;
for (const word of ["down", "revenue", "sev1", "checkout", "wake"]) {
  if (text.includes(word)) { label = "urgent"; sure = true; }
}
for (const word of ["demo", "toy", "week", "no sla", "fine"]) {
  if (text.includes(word)) { label = "low"; sure = true; }
}
if (sure) ({ label, by: "quick" });
else tool("ask_up", { note });`;

export const CAREFUL_AGENT = `const note = tool("note", {});
const text = note.toLowerCase();
let label = "normal";
if (text.includes("real time") || text.includes("payments")) label = "urgent";
if (text.includes("fallback") || text.includes("daily")) label = "normal";
({ label, by: "careful" });`;

export const Priority = Schema.Literals(["urgent", "normal", "low"]);

export type Priority = typeof Priority.Type;

export const Decided = Schema.TaggedStruct("Decided", {});

export const Escalated = Schema.TaggedStruct("Escalated", { pauseBytes: Schema.Number });

export const Route = Schema.Union([Decided, Escalated]);

export type Route = typeof Route.Type;

export const isEscalated = Schema.is(Escalated);

export const Pass = Schema.TaggedStruct("Pass", {});

export const Reject = Schema.TaggedStruct("Reject", { expected: Priority });

export const Verdict = Schema.Union([Pass, Reject]);

export type Verdict = typeof Verdict.Type;

export const isPass = Schema.is(Pass);

export const SwarmItem = Schema.Struct({
	note: Schema.String,
	label: Schema.String,
	by: Schema.String,
	route: Route,
	verdict: Verdict,
	events: Schema.Array(Schema.String),
});

export type SwarmItem = typeof SwarmItem.Type;

export const SwarmRun = Schema.Struct({
	items: Schema.Array(SwarmItem),
	programs: Schema.Number,
	pauses: Schema.Number,
	passed: Schema.Number,
	ms: Schema.Number,
});

export type SwarmRun = typeof SwarmRun.Type;

export const SwarmRunJson = Schema.fromJsonString(SwarmRun);
