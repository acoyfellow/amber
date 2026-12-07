import type { View } from "@effect/ui";
import type { Html } from "@effect/ui/html";
import { Option, Schema } from "effect";
import type { Message } from "../message";
import { highlight } from "./highlight";

export type H = Html.H<Message>;

export type Node<M = Message> = View.Content<M> | string;

export const BUTTON = "inline-flex h-9 items-center justify-center gap-2 rounded-md px-3.5 text-[14px] font-medium transition-colors disabled:cursor-not-allowed disabled:opacity-40";

export const PRIMARY = `${BUTTON} bg-accent text-accent-ink hover:opacity-90`;

export const SECONDARY = `${BUTTON} border border-line-strong bg-bg text-ink hover:bg-raised`;

export const DANGER = `${BUTTON} border border-bad-line bg-bg text-bad hover:bg-bad-soft`;

export const CARD = "rounded-xl border border-line bg-bg";

export const REPO = "https://github.com/acoyfellow/amber";

export const button = (h: H, label: Node, message: Message, style: string, disabled = false) =>
	h.button.attr("type", "button").disabled(disabled).class(style).on("click", message).children(label);

export const link = <M>(h: Html.H<M>, label: string, href: string, style: string) =>
	href.startsWith("http")
		? h.a.attrs({ href, target: "_blank", rel: "noreferrer" }).class(style).children(label)
		: h.a.attr("href", href).class(style).children(label);

export const code = <M>(h: Html.H<M>, text: string, style = "") =>
	h.pre.class("max-w-full overflow-x-auto rounded-lg border border-line bg-panel p-4 font-mono text-[12px] leading-[1.65] text-ink sm:text-[12.5px]", style).children(h.code.children(highlight(h, text)));

export const inline = <M>(h: Html.H<M>, text: string) => h.code.class("rounded bg-raised px-1.5 py-0.5 font-mono text-[0.88em]").children(text);

export const kilobytes = (size: number): string => (size < 1024 ? `${size} B` : `${(size / 1024).toFixed(1)} KB`);

const parseJson = Schema.decodeUnknownOption(Schema.fromJsonString(Schema.Json));

export const pretty = (text: string): string => Option.match(parseJson(text), { onNone: () => text, onSome: (value) => JSON.stringify(value, null, 2) });

export const eyebrow = <M>(h: Html.H<M>, text: string) => h.p.class("font-mono text-[12px] tracking-wide text-amber uppercase").children(text);

export const sectionTitle = <M>(h: Html.H<M>, id: string, kicker: string, title: string, lede: string) =>
	h.div.class("mb-8 max-w-2xl").children(
		eyebrow(h, kicker),
		h.h2.id(id).class("mt-2 scroll-mt-24 text-[24px] leading-tight sm:text-[28px] font-semibold tracking-[-0.02em]").children(title),
		h.p.class("mt-3 text-dim").children(lede),
	);
