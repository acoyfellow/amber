import { type H, link, REPO } from "./ui";

const DRAGON_BODY: ReadonlyArray<readonly [number, number]> = [
	[28, 0], [30, 0], [26, 2], [28, 2], [30, 2], [32, 2], [24, 4], [26, 4], [28, 4], [30, 4], [32, 4], [34, 4],
	[0, 6], [22, 6], [24, 6], [26, 6], [28, 6], [30, 6], [0, 8], [2, 8], [20, 8], [22, 8], [24, 8], [26, 8],
	[2, 10], [4, 10], [10, 10], [12, 10], [14, 10], [16, 10], [18, 10], [20, 10], [22, 10], [24, 10],
	[4, 12], [6, 12], [8, 12], [10, 12], [12, 12], [14, 12], [16, 12], [18, 12], [20, 12], [22, 12], [24, 12],
	[6, 14], [8, 14], [10, 14], [12, 14], [14, 14], [16, 14], [18, 14], [20, 14], [22, 14],
	[8, 16], [10, 16], [18, 16], [20, 16], [8, 18], [18, 18],
];

const WING_UP: ReadonlyArray<readonly [number, number]> = [
	[12, 2], [14, 2], [14, 4], [16, 4], [18, 4], [16, 6], [18, 6], [20, 6], [22, 6], [18, 8], [20, 8], [22, 8], [24, 8],
];

const WING_DOWN: ReadonlyArray<readonly [number, number]> = [
	[18, 6], [20, 6], [22, 6], [24, 6], [16, 8], [18, 8], [20, 8], [22, 8], [14, 10], [16, 10], [18, 10], [12, 12], [14, 12],
];

const BELLY: ReadonlyArray<readonly [number, number]> = [
	[12, 12], [14, 12], [16, 12], [18, 12], [20, 12], [22, 12], [14, 14], [16, 14], [18, 14], [20, 14],
];

const FIRE: ReadonlyArray<readonly [number, number, string]> = [
	[36, 4, "f1 hot"], [40, 2, "f2"], [40, 6, "f2"], [44, 0, "f3 hot"], [44, 4, "f3"], [46, 8, "f3"],
	[50, 2, "f4 hot"], [52, 6, "f4"], [56, 4, "f4"],
];

const px = (h: H, x: number, y: number, cls?: string) =>
	h.el("rect").attrs(cls === undefined ? { x: String(x), y: String(y), width: "2", height: "2" } : { x: String(x), y: String(y), width: "2", height: "2", class: cls });

const cloudflareLogo = (h: H) =>
	h
		.el("svg")
		.attrs({ viewBox: "0 0 341 156", width: "52", height: "24", role: "img", "aria-label": "Cloudflare", class: "block flex-none" })
		.children(
			h.el("path").attrs({
				d: "M275.125 68.25C311.507 68.25 341 97.9335 341 134.55C341 141.077 340.063 147.385 338.317 153.343C337.848 154.943 336.363 156 334.706 156H243.056C241.697 156 240.76 154.628 241.247 153.351L242.999 148.76C248.595 134.03 264.56 121.963 279.331 121.256L307.33 119.813C308.826 119.736 310 118.492 310 116.985C310 115.485 308.838 114.245 307.351 114.157L281.059 112.601C266.924 111.877 260.018 99.2932 263.82 86.179L268.195 71.0866C268.64 69.5514 269.971 68.4343 271.557 68.3476C272.738 68.2831 273.928 68.25 275.125 68.25Z",
				fill: "#FF9910",
			}),
			h.el("path").attrs({
				d: "M184.062 0C222 0 253.868 26.1297 262.882 61.4824C263.26 62.967 263.142 64.5333 262.601 65.9662L255.383 85.0897C249.787 99.8196 235.406 112.593 219.134 112.593L93.7928 114.043C92.2801 114.061 91.063 115.3 91.0625 116.823C91.0625 118.344 92.2776 119.585 93.789 119.605L217.365 121.248C231.531 121.248 238.406 134.556 234.606 147.671L233.011 153.189C232.53 154.855 231.014 156 229.291 156H3.90889C1.98075 156 0.330745 154.574 0.17634 152.64C0.0594555 151.175 0 149.695 0 148.2C0 119.723 21.6617 96.3403 49.306 93.8266C48.7387 91.2419 48.4375 88.5564 48.4375 85.8C48.4375 65.3379 64.919 48.75 85.25 48.75C93.3413 48.75 100.822 51.3789 106.897 55.8321C117.716 23.3806 148.176 0 184.062 0Z",
				fill: "#FF5F08",
			}),
		);

const dragon = (h: H) =>
	h.span.attr("aria-hidden", "true").class("dragon").children(
		h
			.el("svg")
			.attrs({ viewBox: "0 0 64 20", "shape-rendering": "crispEdges" })
			.children(
				...DRAGON_BODY.map(([x, y]) => px(h, x, y)),
				h.el("g").attr("class", "wing-up").children(...WING_UP.map(([x, y]) => px(h, x, y))),
				h.el("g").attr("class", "wing-down").children(...WING_DOWN.map(([x, y]) => px(h, x, y))),
				h.el("g").attr("class", "belly").children(...BELLY.map(([x, y]) => px(h, x, y))),
				px(h, 30, 2, "eye"),
				h.el("g").attr("class", "fire").children(...FIRE.map(([x, y, cls]) => px(h, x, y, cls))),
			),
	);

export const siteFooter = (h: H) =>
	h.footer.class("relative z-[3] mt-20 border-t border-line bg-bg").children(
		h.div.class("relative mx-auto max-w-6xl px-4 py-8 sm:px-5").children(
			h.div.attr("aria-hidden", "true").class("peek").children(
				h.img.attrs({ src: "/brand/astronaut-peek.webp", alt: "", width: "400", height: "362" }).class("astronaut"),
			),
			h.div.class("flex flex-wrap items-center justify-between gap-x-6 gap-y-4 text-[13px] text-faint").children(
				h.div.class("flex max-w-[460px] items-center gap-3.5").children(
					cloudflareLogo(h),
					h.p.class("m-0 leading-snug").children(
						h.strong.class("font-semibold text-dim").children("OSS experiment, not officially endorsed by Cloudflare."),
						" Here be dragons.",
						dragon(h),
					),
				),
				h.div.class("flex flex-wrap items-center gap-x-4 gap-y-1.5 font-mono text-[12px]").children(
					link(h, "Brand", "/brand/", "underline hover:text-ink"),
					link(h, "llms.txt", "/llms.txt", "underline hover:text-ink"),
					link(h, "GitHub", REPO, "underline hover:text-ink"),
					h.span.children("Built on Durable Objects · MIT"),
				),
			),
		),
	);
