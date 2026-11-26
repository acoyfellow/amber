import { mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";

const OUT = join(process.cwd(), "site/client/public/brand");

const PATTERNS = join(OUT, "patterns");

mkdirSync(PATTERNS, { recursive: true });

mkdirSync(join(OUT, "png"), { recursive: true });

const CX = 256;

const CY = 256;

const R = 198;

const COS30 = Math.sqrt(3) / 2;

const hexVerts = (r, cx = CX, cy = CY) => [
	[cx, cy - r],
	[cx + r * COS30, cy - r * 0.5],
	[cx + r * COS30, cy + r * 0.5],
	[cx, cy + r],
	[cx - r * COS30, cy + r * 0.5],
	[cx - r * COS30, cy - r * 0.5],
];

const roundedPoly = (pts, radius) => {
	const n = pts.length;
	const parts = [];

	for (let i = 0; i < n; i++) {
		const prev = pts[(i - 1 + n) % n];
		const curr = pts[i];
		const next = pts[(i + 1) % n];
		const v1x = prev[0] - curr[0];
		const v1y = prev[1] - curr[1];
		const v2x = next[0] - curr[0];
		const v2y = next[1] - curr[1];
		const d1 = Math.hypot(v1x, v1y);
		const d2 = Math.hypot(v2x, v2y);
		const rr = Math.min(radius, d1 * 0.45, d2 * 0.45);
		const p1x = curr[0] + (v1x / d1) * rr;
		const p1y = curr[1] + (v1y / d1) * rr;
		const p2x = curr[0] + (v2x / d2) * rr;
		const p2y = curr[1] + (v2y / d2) * rr;
		parts.push(i === 0 ? `M ${p1x.toFixed(2)} ${p1y.toFixed(2)}` : `L ${p1x.toFixed(2)} ${p1y.toFixed(2)}`);
		parts.push(`Q ${curr[0].toFixed(2)} ${curr[1].toFixed(2)} ${p2x.toFixed(2)} ${p2y.toFixed(2)}`);
	}

	parts.push("Z");

	return parts.join(" ");
};

const outerPts = hexVerts(R);

const innerPts = hexVerts(R * 0.78);

const rimPts = hexVerts(R * 0.935);

const [T, TR, BR, B, BL, TL] = outerPts;

const outerHexPath = roundedPoly(outerPts, 38);

const innerHexPath = roundedPoly(innerPts, 26);

const rimHexPath = roundedPoly(rimPts, 33);

const topFacePath = roundedPoly([T, TR, [CX, CY], TL], 22);

const leftFacePath = roundedPoly([TL, [CX, CY], B, BL], 22);

const rightFacePath = roundedPoly([[CX, CY], TR, BR, B], 22);

const fossilSvg = ({ fill, wingFill, wingOpacity, stroke, scale = 1, dx = 0, dy = 0 }) => `
  <g transform="translate(${(CX + dx).toFixed(1)} ${(CY + dy).toFixed(1)}) rotate(-34) scale(${scale})">
    <path d="M -6 -22 C -34 -56 -82 -60 -92 -36 C -99 -20 -64 0 -13 2 Z" fill="${wingFill}" fill-opacity="${wingOpacity}" stroke="${stroke}" stroke-width="3" stroke-linejoin="round"/>
    <path d="M 6 -22 C 34 -56 82 -60 92 -36 C 99 -20 64 0 13 2 Z" fill="${wingFill}" fill-opacity="${wingOpacity}" stroke="${stroke}" stroke-width="3" stroke-linejoin="round"/>
    <path d="M -7 2 C -34 -2 -64 10 -66 26 C -68 38 -40 40 -10 22 Z" fill="${wingFill}" fill-opacity="${(wingOpacity * 0.78).toFixed(2)}" stroke="${stroke}" stroke-width="2.4" stroke-linejoin="round"/>
    <path d="M 7 2 C 34 -2 64 10 66 26 C 68 38 40 40 10 22 Z" fill="${wingFill}" fill-opacity="${(wingOpacity * 0.78).toFixed(2)}" stroke="${stroke}" stroke-width="2.4" stroke-linejoin="round"/>
    <path d="M -16 -32 Q -46 -37 -66 -27 M 16 -32 Q 46 -37 66 -27" fill="none" stroke="${stroke}" stroke-width="1.8" stroke-linecap="round" opacity="0.5"/>
    <path d="M -4 -52 Q -14 -76 -26 -84 M 4 -52 Q 14 -76 26 -84" fill="none" stroke="${fill}" stroke-width="4" stroke-linecap="round"/>
    <path d="M -10 -14 L -32 -4 L -46 14 M 10 -14 L 32 -4 L 46 14" fill="none" stroke="${fill}" stroke-width="3.8" stroke-linecap="round" stroke-linejoin="round"/>
    <path d="M -8 18 L -28 42 L -34 66 M 8 18 L 28 42 L 34 66" fill="none" stroke="${fill}" stroke-width="3.8" stroke-linecap="round" stroke-linejoin="round"/>
    <circle cx="0" cy="-46" r="10.5" fill="${fill}"/>
    <ellipse cx="0" cy="-14" rx="13" ry="22" fill="${fill}"/>
    <path d="M -9 8 C -11 38 -6 70 0 92 C 6 70 11 38 9 8 Z" fill="${fill}"/>
  </g>`;

const mark3d = () => `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 512 512" fill="none">
  <defs>
    <clipPath id="cube-clip">
      <path d="${outerHexPath}"/>
    </clipPath>
    <radialGradient id="core-glow" cx="46%" cy="44%" r="54%">
      <stop offset="0%" stop-color="#FFFBEB"/>
      <stop offset="28%" stop-color="#FDE68A"/>
      <stop offset="62%" stop-color="#F59E0B"/>
      <stop offset="100%" stop-color="#B45309"/>
    </radialGradient>
    <linearGradient id="top-glass" x1="256" y1="60" x2="256" y2="262" gradientUnits="userSpaceOnUse">
      <stop offset="0%" stop-color="#FFFBEB" stop-opacity="0.72"/>
      <stop offset="48%" stop-color="#FDE68A" stop-opacity="0.34"/>
      <stop offset="100%" stop-color="#F59E0B" stop-opacity="0.16"/>
    </linearGradient>
    <linearGradient id="left-glass" x1="86" y1="170" x2="256" y2="440" gradientUnits="userSpaceOnUse">
      <stop offset="0%" stop-color="#FBBF24" stop-opacity="0.36"/>
      <stop offset="55%" stop-color="#D97706" stop-opacity="0.48"/>
      <stop offset="100%" stop-color="#92400E" stop-opacity="0.72"/>
    </linearGradient>
    <linearGradient id="right-glass" x1="256" y1="220" x2="426" y2="395" gradientUnits="userSpaceOnUse">
      <stop offset="0%" stop-color="#B45309" stop-opacity="0.46"/>
      <stop offset="58%" stop-color="#78350F" stop-opacity="0.74"/>
      <stop offset="100%" stop-color="#451A03" stop-opacity="0.88"/>
    </linearGradient>
    <linearGradient id="rim-stroke" x1="120" y1="75" x2="395" y2="438" gradientUnits="userSpaceOnUse">
      <stop offset="0%" stop-color="#FEF3C7" stop-opacity="0.95"/>
      <stop offset="35%" stop-color="#FBBF24" stop-opacity="0.75"/>
      <stop offset="72%" stop-color="#B45309" stop-opacity="0.75"/>
      <stop offset="100%" stop-color="#451A03" stop-opacity="0.9"/>
    </linearGradient>
    <linearGradient id="top-sheen" x1="150" y1="110" x2="340" y2="230" gradientUnits="userSpaceOnUse">
      <stop offset="0%" stop-color="#FFFFFF" stop-opacity="0.58"/>
      <stop offset="55%" stop-color="#FFFBEB" stop-opacity="0.14"/>
      <stop offset="100%" stop-color="#FFFFFF" stop-opacity="0"/>
    </linearGradient>
    <radialGradient id="fossil-shadow" cx="50%" cy="50%" r="50%">
      <stop offset="0%" stop-color="#451A03" stop-opacity="0.32"/>
      <stop offset="100%" stop-color="#451A03" stop-opacity="0"/>
    </radialGradient>
    <linearGradient id="y-highlight" x1="120" y1="168" x2="256" y2="420" gradientUnits="userSpaceOnUse">
      <stop offset="0%" stop-color="#FFFBEB" stop-opacity="0.88"/>
      <stop offset="45%" stop-color="#FDE68A" stop-opacity="0.55"/>
      <stop offset="100%" stop-color="#F59E0B" stop-opacity="0.12"/>
    </linearGradient>
    <linearGradient id="y-right" x1="392" y1="168" x2="256" y2="256" gradientUnits="userSpaceOnUse">
      <stop offset="0%" stop-color="#FEF3C7" stop-opacity="0.78"/>
      <stop offset="100%" stop-color="#FDE68A" stop-opacity="0.45"/>
    </linearGradient>
  </defs>

  <g clip-path="url(#cube-clip)">
    <path d="${outerHexPath}" fill="url(#core-glow)"/>
    <path d="M ${T[0].toFixed(1)} ${T[1].toFixed(1)} L ${CX} ${CY} L ${BL[0].toFixed(1)} ${BL[1].toFixed(1)} L ${TL[0].toFixed(1)} ${TL[1].toFixed(1)} Z" fill="#FDE68A" fill-opacity="0.18"/>
    <path d="M ${T[0].toFixed(1)} ${T[1].toFixed(1)} L ${TR[0].toFixed(1)} ${TR[1].toFixed(1)} L ${BR[0].toFixed(1)} ${BR[1].toFixed(1)} L ${CX} ${CY} Z" fill="#78350F" fill-opacity="0.16"/>
    <path d="${innerHexPath}" fill="#FFFBEB" fill-opacity="0.16" stroke="#FEF3C7" stroke-opacity="0.32" stroke-width="2.5"/>
    <ellipse cx="268" cy="272" rx="88" ry="64" transform="rotate(-24 268 272)" fill="url(#fossil-shadow)"/>
    ${fossilSvg({ fill: "#2B1104", wingFill: "#4A1E08", wingOpacity: 0.72, stroke: "#2B1104", scale: 0.96, dx: 0, dy: 4 })}
    <path d="${topFacePath}" fill="url(#top-glass)"/>
    <path d="${leftFacePath}" fill="url(#left-glass)"/>
    <path d="${rightFacePath}" fill="url(#right-glass)"/>
    <path d="M ${(TL[0] + 24).toFixed(1)} ${(TL[1] + 6).toFixed(1)} L ${T[0].toFixed(1)} ${(T[1] + 22).toFixed(1)} L ${(TR[0] - 24).toFixed(1)} ${(TR[1] + 6).toFixed(1)} L ${CX} ${(CY - 14).toFixed(1)} Z" fill="url(#top-sheen)"/>
    <path d="M ${(TL[0] + 18).toFixed(1)} ${(TL[1] + 10).toFixed(1)} L ${CX} ${CY} L ${CX} ${(B[1] - 22).toFixed(1)}" stroke="url(#y-highlight)" stroke-width="5.5" stroke-linecap="round" stroke-linejoin="round"/>
    <path d="M ${(TR[0] - 18).toFixed(1)} ${(TR[1] + 10).toFixed(1)} L ${CX} ${CY}" stroke="url(#y-right)" stroke-width="5" stroke-linecap="round"/>
    <circle cx="${CX}" cy="${CY}" r="7" fill="#FFFBEB" fill-opacity="0.72"/>
    <circle cx="176" cy="204" r="6" fill="#FFFBEB" fill-opacity="0.58"/>
    <circle cx="192" cy="188" r="3" fill="#FFFBEB" fill-opacity="0.48"/>
    <circle cx="332" cy="316" r="4.5" fill="#FDE68A" fill-opacity="0.34"/>
    <path d="${rimHexPath}" stroke="#FFFBEB" stroke-opacity="0.28" stroke-width="2.5"/>
  </g>
  <path d="${outerHexPath}" stroke="url(#rim-stroke)" stroke-width="7"/>
</svg>`;

const markMono = (color = "currentColor") => `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 512 512" fill="none">
  <defs>
    <mask id="y-cutout">
      <rect width="512" height="512" fill="#fff"/>
      <circle cx="${CX}" cy="${CY}" r="94" fill="#000"/>
    </mask>
  </defs>
  <path d="${outerHexPath}" stroke="${color}" stroke-width="26" stroke-linejoin="round"/>
  <g mask="url(#y-cutout)">
    <path d="M ${(TL[0] + 14).toFixed(1)} ${(TL[1] + 8).toFixed(1)} L ${CX} ${CY} L ${(TR[0] - 14).toFixed(1)} ${(TR[1] + 8).toFixed(1)} M ${CX} ${CY} L ${CX} ${(B[1] - 16).toFixed(1)}" stroke="${color}" stroke-width="15" stroke-linecap="round" stroke-linejoin="round" opacity="0.45"/>
  </g>
  ${fossilSvg({ fill: color, wingFill: color, wingOpacity: 0.24, stroke: color, scale: 0.94, dx: 0, dy: 4 })}
</svg>`;

const markSolidMono = (fg = "#171717", bg = "#FFFFFF") => `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 512 512" fill="none">
  <defs>
    <mask id="solid-y-cutout">
      <rect width="512" height="512" fill="#fff"/>
      <circle cx="${CX}" cy="${CY}" r="96" fill="#000"/>
    </mask>
  </defs>
  <path d="${outerHexPath}" fill="${fg}"/>
  <g mask="url(#solid-y-cutout)">
    <path d="M ${(TL[0] + 18).toFixed(1)} ${(TL[1] + 10).toFixed(1)} L ${CX} ${CY} L ${(TR[0] - 18).toFixed(1)} ${(TR[1] + 10).toFixed(1)} M ${CX} ${CY} L ${CX} ${(B[1] - 20).toFixed(1)}" stroke="${bg}" stroke-width="15" stroke-linecap="round" stroke-linejoin="round" opacity="0.34"/>
  </g>
  ${fossilSvg({ fill: bg, wingFill: bg, wingOpacity: 0.34, stroke: bg, scale: 0.95, dx: 0, dy: 4 })}
</svg>`;

const faviconSvg = () => `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64" fill="none">
  <defs>
    <radialGradient id="fc" cx="44%" cy="40%" r="58%">
      <stop offset="0%" stop-color="#FEF3C7"/>
      <stop offset="45%" stop-color="#F59E0B"/>
      <stop offset="100%" stop-color="#92400E"/>
    </radialGradient>
    <linearGradient id="ft" x1="32" y1="6" x2="32" y2="33" gradientUnits="userSpaceOnUse">
      <stop offset="0%" stop-color="#FFFBEB" stop-opacity="0.72"/>
      <stop offset="100%" stop-color="#F59E0B" stop-opacity="0.18"/>
    </linearGradient>
    <linearGradient id="fr" x1="32" y1="28" x2="56" y2="50" gradientUnits="userSpaceOnUse">
      <stop offset="0%" stop-color="#92400E" stop-opacity="0.45"/>
      <stop offset="100%" stop-color="#451A03" stop-opacity="0.86"/>
    </linearGradient>
    <clipPath id="fclip">
      <path d="M 27 7.5 Q 32 4.5 37 7.5 L 53 16.8 Q 58 19.7 58 25.5 L 58 38.5 Q 58 44.3 53 47.2 L 37 56.5 Q 32 59.5 27 56.5 L 11 47.2 Q 6 44.3 6 38.5 L 6 25.5 Q 6 19.7 11 16.8 Z"/>
    </clipPath>
  </defs>
  <g clip-path="url(#fclip)">
    <rect width="64" height="64" fill="url(#fc)"/>
    <g transform="translate(32 33) rotate(-32) scale(0.125)">
      <path d="M -8 -18 C -36 -52 -88 -62 -102 -36 C -112 -18 -72 6 -16 6 Z" fill="#3B1605" fill-opacity="0.8"/>
      <path d="M 8 -18 C 36 -52 88 -62 102 -36 C 112 -18 72 6 16 6 Z" fill="#3B1605" fill-opacity="0.8"/>
      <circle cx="0" cy="-42" r="13" fill="#230D02"/>
      <ellipse cx="0" cy="-10" rx="17" ry="26" fill="#230D02"/>
      <path d="M -12 10 C -14 40 -9 70 0 92 C 9 70 14 40 12 10 Z" fill="#230D02"/>
    </g>
    <path d="M 32 5 L 58 20 L 32 33 L 6 20 Z" fill="url(#ft)"/>
    <path d="M 32 33 L 58 20 L 58 44 L 32 59 Z" fill="url(#fr)"/>
    <path d="M 10 21 L 32 33 L 54 21 M 32 33 L 32 56" stroke="#FFFBEB" stroke-opacity="0.62" stroke-width="1.6" stroke-linecap="round"/>
  </g>
  <path d="M 27 7.5 Q 32 4.5 37 7.5 L 53 16.8 Q 58 19.7 58 25.5 L 58 38.5 Q 58 44.3 53 47.2 L 37 56.5 Q 32 59.5 27 56.5 L 11 47.2 Q 6 44.3 6 38.5 L 6 25.5 Q 6 19.7 11 16.8 Z" stroke="#FDE68A" stroke-opacity="0.7" stroke-width="1.5"/>
</svg>`;

const stripSvgTag = (svg) => svg.replace(/^<svg[^>]*>/, "").replace(/<\/svg>\s*$/, "");

const wordmark = ({ theme, mono = false, tagline = false }) => {
	const ink = mono ? "currentColor" : theme === "dark" ? "#F5F3EF" : "#171717";
	const dim = theme === "dark" ? "#A09990" : "#57534E";
	const w = tagline ? 560 : 420;
	const h = tagline ? 148 : 120;
	const innerMark = mono ? stripSvgTag(markMono(ink)) : stripSvgTag(mark3d());

	return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${w} ${h}" fill="none">
  <g transform="translate(8 ${tagline ? 18 : 8}) scale(${tagline ? 0.218 : 0.203})">
    ${innerMark}
  </g>
  <text x="${tagline ? 136 : 124}" y="${tagline ? 78 : 79}" fill="${ink}" font-family="'Google Sans Flex','Google Sans',system-ui,-apple-system,sans-serif" font-size="${tagline ? 58 : 62}" font-weight="600" letter-spacing="-0.03em">amber</text>
  ${tagline ? `<text x="138" y="110" fill="${dim}" font-family="'Google Sans Flex','Google Sans',system-ui,-apple-system,sans-serif" font-size="20" font-weight="400">Pause code your agent wrote.</text>` : ""}
</svg>`;
};

const appIcon = ({ bg, rx = 112, scale = 0.78 }) => {
	const offset = ((512 - 512 * scale) / 2).toFixed(1);

	return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 512 512" fill="none">
  <rect width="512" height="512" rx="${rx}" fill="${bg}"/>
  <g transform="translate(${offset} ${offset}) scale(${scale})">
    ${stripSvgTag(mark3d())}
  </g>
</svg>`;
};

const constructionSvg = () => {
	const cx = 420;
	const cy = 220;
	const r = 160;
	const pts = hexVerts(r, cx, cy);
	const iPts = hexVerts(r * 0.78, cx, cy);
	const [, tr, , b, , tl] = pts;
	const outer = roundedPoly(pts, 31);
	const inner = roundedPoly(iPts, 21);

	return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 840 440" fill="none">
  <rect width="840" height="440" fill="#141312"/>
  <g stroke="#2a2724" stroke-width="1">
    ${Array.from({ length: 17 }, (_, i) => `<line x1="${i * 52 + 4}" y1="0" x2="${i * 52 + 4}" y2="440"/>`).join("")}
    ${Array.from({ length: 9 }, (_, i) => `<line x1="0" y1="${i * 52 + 12}" x2="840" y2="${i * 52 + 12}"/>`).join("")}
  </g>
  <g stroke="#5b9cff" stroke-opacity="0.38" stroke-dasharray="5 5" stroke-width="1.2">
    <line x1="${cx}" y1="24" x2="${cx}" y2="416"/>
    <line x1="170" y1="${cy}" x2="670" y2="${cy}"/>
    <line x1="${(cx - 210).toFixed(1)}" y1="${(cy - 121.2).toFixed(1)}" x2="${(cx + 210).toFixed(1)}" y2="${(cy + 121.2).toFixed(1)}"/>
    <line x1="${(cx - 210).toFixed(1)}" y1="${(cy + 121.2).toFixed(1)}" x2="${(cx + 210).toFixed(1)}" y2="${(cy - 121.2).toFixed(1)}"/>
    <circle cx="${cx}" cy="${cy}" r="${r}"/>
    <circle cx="${cx}" cy="${cy}" r="${(r * 0.56).toFixed(1)}"/>
  </g>
  <polygon points="${pts.map(([x, y]) => `${x.toFixed(1)},${y.toFixed(1)}`).join(" ")}" stroke="#f59e0b" stroke-opacity="0.32" stroke-dasharray="3 4" stroke-width="1.2"/>
  <path d="${inner}" stroke="#f59e0b" stroke-opacity="0.35" stroke-width="1.5"/>
  <path d="${outer}" stroke="#fbbf24" stroke-width="3"/>
  <path d="M ${tl[0].toFixed(1)} ${tl[1].toFixed(1)} L ${cx} ${cy} L ${tr[0].toFixed(1)} ${tr[1].toFixed(1)} M ${cx} ${cy} L ${cx} ${b[1].toFixed(1)}" stroke="#fbbf24" stroke-opacity="0.6" stroke-width="1.8"/>
  <g transform="translate(${cx - 256} ${cy - 256})">
    ${fossilSvg({ fill: "#F5F3EF", wingFill: "#FBBF24", wingOpacity: 0.25, stroke: "#FDE68A", scale: 0.78, dx: 0, dy: 2 })}
  </g>
  ${pts.map(([x, y]) => `<circle cx="${x.toFixed(1)}" cy="${y.toFixed(1)}" r="4" fill="#5b9cff"/>`).join("")}
  <circle cx="${cx}" cy="${cy}" r="4.5" fill="#fbbf24"/>
  <g font-family="'Google Sans Mono',ui-monospace,monospace" font-size="11.5" fill="#a09990">
    <text x="610" y="74">isometric angle = 30°</text>
    <text x="610" y="96">outer radius R = 198</text>
    <text x="610" y="118">ice bevel fillet r = 38</text>
    <text x="610" y="140">refracted core = 0.78 R</text>
    <text x="610" y="162">fossil tilt = −32°</text>
    <text x="610" y="184">mono stroke = 26 / 15</text>
    <text x="58" y="396" fill="#5b9cff">6 outer vertices on R · center Y-junction marks the 3 ice facets</text>
  </g>
</svg>`;
};

const patternIsometric = (stroke, opacity) => `<svg xmlns="http://www.w3.org/2000/svg" width="96" height="110.85" viewBox="0 0 96 110.85" fill="none">
  <g stroke="${stroke}" stroke-opacity="${opacity}" stroke-width="1">
    <path d="M 48 0 L 96 27.71 L 96 83.14 L 48 110.85 L 0 83.14 L 0 27.71 Z"/>
    <path d="M 0 27.71 L 48 55.43 L 96 27.71 M 48 55.43 L 48 110.85"/>
  </g>
</svg>`;

const patternFacets = (stroke, opacity) => `<svg xmlns="http://www.w3.org/2000/svg" width="80" height="80" viewBox="0 0 80 80" fill="none">
  <path d="M 40 8 L 68 24 L 68 56 L 40 72 L 12 56 L 12 24 Z" stroke="${stroke}" stroke-opacity="${opacity}" stroke-width="1.2" stroke-linejoin="round"/>
  <circle cx="40" cy="40" r="2.2" fill="${stroke}" fill-opacity="${opacity}"/>
</svg>`;

const patternDots = (fill, opacity) => `<svg xmlns="http://www.w3.org/2000/svg" width="24" height="24" viewBox="0 0 24 24" fill="none">
  <circle cx="12" cy="12" r="1.4" fill="${fill}" fill-opacity="${opacity}"/>
</svg>`;

const socialSvg = () => `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1200 630" fill="none">
  <defs>
    <radialGradient id="sbg" cx="78%" cy="48%" r="55%">
      <stop offset="0%" stop-color="#2e1d08"/>
      <stop offset="55%" stop-color="#141312"/>
      <stop offset="100%" stop-color="#0d0c0b"/>
    </radialGradient>
  </defs>
  <rect width="1200" height="630" fill="url(#sbg)"/>
  <g opacity="0.06" stroke="#fde68a" stroke-width="1">
    ${Array.from({ length: 14 }, (_, col) =>
		Array.from({ length: 7 }, (_, row) => {
			const x = col * 96 + (row % 2 ? 48 : 0) - 48;
			const y = row * 110 - 20;

			return `<path d="M ${x + 48} ${y} L ${x + 96} ${y + 28} L ${x + 96} ${y + 83} L ${x + 48} ${y + 111} L ${x} ${y + 83} L ${x} ${y + 28} Z"/>`;
		}).join(""),
	).join("")}
  </g>
  <g transform="translate(700 84) scale(0.88)">
    ${stripSvgTag(mark3d())}
  </g>
  <text x="84" y="138" fill="#fbbf24" font-family="'Google Sans Mono',ui-monospace,monospace" font-size="18" letter-spacing="0.14em">OPEN SOURCE · CLOUDFLARE DURABLE OBJECTS</text>
  <text x="84" y="256" fill="#f5f3ef" font-family="'Google Sans Flex','Google Sans',system-ui,sans-serif" font-size="96" font-weight="600" letter-spacing="-0.03em">amber</text>
  <text x="84" y="330" fill="#d6d3d1" font-family="'Google Sans Flex','Google Sans',system-ui,sans-serif" font-size="34" font-weight="400">Pause code your agent wrote.</text>
  <text x="84" y="388" fill="#a09990" font-family="'Google Sans Flex','Google Sans',system-ui,sans-serif" font-size="22" font-weight="400">Freeze JavaScript in SQLite. Survive server kills.</text>
  <text x="84" y="422" fill="#a09990" font-family="'Google Sans Flex','Google Sans',system-ui,sans-serif" font-size="22" font-weight="400">Resume on the exact same line with 0 LLM tokens.</text>
  <text x="84" y="556" fill="#78716c" font-family="'Google Sans Mono',ui-monospace,monospace" font-size="20">amber.customer0.dev</text>
</svg>`;

const tokens = {
	name: "amber",
	brand: {
		amber: "#D97706",
		gold: "#FBBF24",
		resin: "#92400E",
		dark: "#141312",
		paper: "#FFFFFF",
	},
	dark: {
		bg: "#0a0a0a",
		panel: "#111111",
		raised: "#1a1a1a",
		line: "#242424",
		"line-strong": "#333333",
		ink: "#ededed",
		dim: "#a1a1a1",
		faint: "#8f8f8f",
		amber: "#fbbf24",
		"amber-soft": "#1f1606",
		"amber-line": "#4a3510",
		ok: "#4fd17a",
		bad: "#ff6166",
		info: "#52a8ff",
	},
	light: {
		bg: "#ffffff",
		panel: "#fafafa",
		raised: "#f2f2f2",
		line: "#ebebeb",
		"line-strong": "#d4d4d4",
		ink: "#171717",
		dim: "#4d4d4d",
		faint: "#737373",
		amber: "#b45309",
		"amber-soft": "#fff7ed",
		"amber-line": "#fcd9b0",
		ok: "#107d32",
		bad: "#c41a1a",
		info: "#0068d6",
	},
	font: {
		sans: '"Google Sans Flex", "Google Sans", system-ui, sans-serif',
		mono: '"Google Sans Mono", "Google Sans Code", ui-monospace, monospace',
	},
};

const swatchList = (map) =>
	Object.entries(map)
		.map(([name, hex]) => `<div class="sw"><i style="background:${hex}"></i><b>${name}</b><code>${hex}</code></div>`)
		.join("");

const html = `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<title>amber brand</title>
<link rel="icon" href="amber-favicon.svg" type="image/svg+xml">
<link rel="preconnect" href="https://fonts.googleapis.com">
<link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>
<link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=Google+Sans+Flex:opsz,wght@6..144,300..700&family=Google+Sans+Mono:wght@400;500&display=swap">
<style>
:root{
  --bg:#141312;--side:#181614;--raise:#1f1d1a;--line:#2a2724;--text:#f5f3ef;--dim:#a09990;--faint:#6e6860;--amber:#D97706;--gold:#FBBF24;
  --sans:"Google Sans Flex","Google Sans",system-ui,sans-serif;
  --mono:"Google Sans Mono","Google Sans Code",ui-monospace,monospace;
}
*{box-sizing:border-box}
body{margin:0;background:var(--bg);color:var(--text);font:400 14px/1.55 var(--sans);-webkit-font-smoothing:antialiased}
.wrap{max-width:1040px;margin:0 auto;padding:52px 28px 88px}
header{display:flex;align-items:center;justify-content:space-between;gap:24px;padding-bottom:36px;border-bottom:1px solid var(--line)}
header p{margin:4px 0 0;color:var(--dim)}
header a{color:var(--gold);text-decoration:none}
header a:hover{text-decoration:underline}
h1{font-size:22px;font-weight:600;margin:0;letter-spacing:-.02em}
h2{font-size:16px;font-weight:600;margin:0 0 6px;letter-spacing:-.01em}
section{padding:44px 0;border-bottom:1px solid var(--line)}
.lede{color:var(--dim);margin:0 0 22px;max-width:64ch}
.grid{display:grid;gap:16px}
.g2{grid-template-columns:repeat(2,1fr)}
.g3{grid-template-columns:repeat(3,1fr)}
.g4{grid-template-columns:repeat(4,1fr)}
@media(max-width:760px){.g2,.g3,.g4{grid-template-columns:1fr 1fr}}
@media(max-width:520px){.g2,.g3,.g4{grid-template-columns:1fr}}
.tile{border-radius:12px;padding:32px 24px 36px;display:grid;place-items:center;min-height:200px;position:relative;box-shadow:inset 0 0 0 1px var(--line)}
.tile.paper{background:#ffffff;box-shadow:none}
.tile.ink{background:#141312}
.tile.raise{background:var(--raise)}
.tile.amber{background:#F59E0B}
.tile small{position:absolute;left:12px;bottom:10px;font:400 11.5px var(--mono);color:var(--faint)}
.tile.paper small{color:#8c8780}
.tile.amber small{color:#5c2d06}
.tile img{max-width:100%;display:block}
code{font:400 .9em var(--mono)}
.sw{display:grid;grid-template-columns:28px 1fr auto;align-items:center;gap:10px;padding:6px 0;border-bottom:1px solid var(--line)}
.sw i{width:28px;height:28px;border-radius:6px;box-shadow:inset 0 0 0 1px rgba(127,127,127,.25)}
.sw b{font-weight:500}
.sw code{color:var(--dim)}
.big-sw{border-radius:12px;padding:20px;min-height:136px;display:flex;flex-direction:column;justify-content:flex-end;gap:2px}
.big-sw b{font-weight:600}
.big-sw code{opacity:.82}
.type .row{display:grid;grid-template-columns:170px 1fr;gap:20px;align-items:baseline;padding:14px 0;border-bottom:1px solid var(--line)}
.type .row > span{color:var(--faint);font:400 12px var(--mono)}
@media(max-width:600px){.type .row{grid-template-columns:1fr;gap:4px}}
.sizes{display:flex;align-items:flex-end;gap:28px;flex-wrap:wrap}
.sizes figure{margin:0;display:grid;gap:8px;justify-items:center}
figcaption{font:400 12px var(--mono);color:var(--faint)}
.mask img{display:block}
.c{border-radius:50%}
.sq{border-radius:30%}
.rr{border-radius:18%}
.pat{min-height:210px}
.dont .tile{min-height:164px}
.dont .x{position:absolute;top:10px;right:12px;color:#ff6b5b;font-weight:600}
.files{width:100%;border-collapse:collapse}
.files td{padding:9px 0;border-bottom:1px solid var(--line);vertical-align:top}
.files td:first-child{width:300px;font-family:var(--mono);font-size:13px}
.files a{color:var(--text);text-decoration:none}
.files a:hover{color:var(--gold);text-decoration:underline}
.clear{position:relative;display:inline-block;padding:48px}
.clear::before{content:"";position:absolute;inset:0;border:1px dashed #5b9cff;border-radius:6px}
.clear::after{content:"";position:absolute;inset:48px;border:1px solid rgba(91,156,255,.35)}
.btab{display:flex;align-items:center;gap:8px;background:#2a2724;color:#f5f3ef;padding:8px 14px;border-radius:8px 8px 0 0;width:220px;font-size:13px}
.btab.l{background:#eceae6;color:#171717}
</style>
</head>
<body>
<div class="wrap">
<header>
  <div>
    <h1>amber brand</h1>
    <p>Logo, monochrome marks, icons, colour and type. Generated by <code>scripts/build-brand.mjs</code> · <a href="/">Back to amber</a></p>
  </div>
  <img src="amber-wordmark-dark.svg" width="160" alt="amber">
</header>

<section>
  <h2>Mark &amp; Lockups</h2>
  <p class="lede">A prehistoric fossil suspended inside a rounded 3D isometric amber ice cube. Translucent golden resin for full-colour surfaces, and a clean single-colour vector mark engineered specifically for black-and-white print, stamps, and monochrome UI.</p>
  <div class="grid g2">
    <div class="tile ink"><img src="amber-mark.svg" width="176" alt="amber 3D mark on dark"><small>amber-mark.svg · dark</small></div>
    <div class="tile paper"><img src="amber-mark.svg" width="176" alt="amber 3D mark on light"><small>amber-mark.svg · paper</small></div>
    <div class="tile raise"><img src="amber-lockup-dark.svg" width="380" alt="amber lockup dark"><small>amber-lockup-dark.svg</small></div>
    <div class="tile paper"><img src="amber-lockup-light.svg" width="380" alt="amber lockup light"><small>amber-lockup-light.svg</small></div>
  </div>
</section>

<section>
  <h2>Black &amp; White (Monochrome)</h2>
  <p class="lede">The monochrome mark drops all gradients and keeps the exact same 3D ice-cube silhouette and centered fossil. Inner facet edges knock out cleanly around the fossil so the geometry stays crisp in 1-bit ink, embossing, laser etching, and single-colour badges.</p>
  <div class="grid g3">
    <div class="tile paper"><img src="amber-mark-bw-dark.svg" width="148" alt="amber mono black on white"><small>amber-mark-bw-dark.svg</small></div>
    <div class="tile ink"><img src="amber-mark-bw-light.svg" width="148" alt="amber mono white on dark"><small>amber-mark-bw-light.svg</small></div>
    <div class="tile amber"><img src="amber-mark-bw-dark.svg" width="148" alt="amber mono black on amber"><small>amber-mark-mono.svg on amber</small></div>
    <div class="tile paper"><img src="amber-mark-solid-dark.svg" width="148" alt="amber solid black badge"><small>amber-mark-solid-dark.svg</small></div>
    <div class="tile ink"><img src="amber-mark-solid-light.svg" width="148" alt="amber solid white badge"><small>amber-mark-solid-light.svg</small></div>
    <div class="tile ink"><img src="amber-wordmark-mono-light.svg" width="240" alt="amber mono wordmark"><small>amber-wordmark-mono.svg</small></div>
  </div>
</section>

<section>
  <h2>Construction</h2>
  <p class="lede">Six outer vertices placed on a 30° isometric circle (R = 198) with soft ice-cube corner fillets (r = 38). An inner refracted core sits at 0.78 R. The fossil rests at −32° inside the middle layer, behind the front translucent facet highlights.</p>
  <div class="tile ink" style="padding:18px"><img src="construction.svg" width="840" alt="amber logo construction grid"></div>
</section>

<section>
  <h2>Clear space and minimum size</h2>
  <p class="lede">Keep empty space around the cube equal to at least a quarter of its height. Use the full 3D mark down to 24px. At 16px, switch to <code>amber-favicon.svg</code> which simplifies wing veins for crisp pixel rendering.</p>
  <div class="grid g2">
    <div class="tile ink"><span class="clear"><img src="amber-mark.svg" width="144" alt=""></span></div>
    <div class="tile ink">
      <div class="sizes">
        <figure><img src="amber-mark.svg" width="120" alt=""><figcaption>120</figcaption></figure>
        <figure><img src="amber-mark.svg" width="64" alt=""><figcaption>64</figcaption></figure>
        <figure><img src="amber-mark.svg" width="32" alt=""><figcaption>32</figcaption></figure>
        <figure><img src="amber-mark.svg" width="24" alt=""><figcaption>24 min</figcaption></figure>
        <figure><img src="amber-favicon.svg" width="16" alt=""><figcaption>16</figcaption></figure>
      </div>
    </div>
  </div>
</section>

<section>
  <h2>App icons &amp; browser tabs</h2>
  <p class="lede">The warm charcoal tile is the default. The maskable icon keeps the ice cube inside the middle 72%, so circle, squircle, and rounded-square OS masks never clip the corners.</p>
  <div class="grid g4">
    <div class="tile raise"><img src="amber-icon.svg" width="136" alt=""><small>amber-icon.svg</small></div>
    <div class="tile raise"><img src="amber-icon-light.svg" width="136" alt=""><small>amber-icon-light.svg</small></div>
    <div class="tile raise"><img src="amber-icon.svg" width="136" alt="" style="border-radius:22%"><small>apple-touch-icon</small></div>
    <div class="tile raise"><img src="amber-icon-maskable.svg" width="136" alt=""><small>amber-icon-maskable.svg</small></div>
  </div>
  <div class="sizes mask" style="margin-top:22px">
    <figure><img class="c" src="amber-icon-maskable.svg" width="88" alt=""><figcaption>circle</figcaption></figure>
    <figure><img class="sq" src="amber-icon-maskable.svg" width="88" alt=""><figcaption>squircle</figcaption></figure>
    <figure><img class="rr" src="amber-icon-maskable.svg" width="88" alt=""><figcaption>rounded</figcaption></figure>
    <figure><img src="amber-icon.svg" width="48" alt="" style="border-radius:10px"><figcaption>48</figcaption></figure>
    <figure><img src="amber-icon.svg" width="32" alt="" style="border-radius:7px"><figcaption>32</figcaption></figure>
    <figure><div class="btab"><img src="amber-favicon.svg" width="16" alt=""> amber</div><figcaption>tab, dark</figcaption></figure>
    <figure><div class="btab l"><img src="amber-favicon.svg" width="16" alt=""> amber</div><figcaption>tab, light</figcaption></figure>
  </div>
</section>

<section>
  <h2>Colour</h2>
  <p class="lede">Warm resin amber on charcoal slate and crisp white paper. UI tokens below match <code>site/client/src/styles.css</code>.</p>
  <div class="grid g4" style="margin-bottom:22px">
    <div class="big-sw" style="background:#FBBF24;color:#141312"><b>Gold</b><code>#FBBF24</code></div>
    <div class="big-sw" style="background:#D97706;color:#141312"><b>Amber</b><code>#D97706</code></div>
    <div class="big-sw" style="background:#92400E;color:#FEF3C7"><b>Resin</b><code>#92400E</code></div>
    <div class="big-sw" style="background:#141312;color:#f5f3ef;box-shadow:inset 0 0 0 1px var(--line)"><b>Slate</b><code>#141312</code></div>
  </div>
  <div class="grid g2">
    <div><h2 style="font-size:14px">Dark</h2>${swatchList(tokens.dark)}</div>
    <div><h2 style="font-size:14px">Light</h2>${swatchList(tokens.light)}</div>
  </div>
</section>

<section class="type">
  <h2>Type</h2>
  <p class="lede">Google Sans Flex for headings and UI copy, Google Sans Mono for scripts, Durable Object IDs, and state-machine telemetry. Weights 400, 500, and 600. Sentence case for headings.</p>
  <div class="row"><span>display 600 / 36</span><div style="font-size:32px;font-weight:600;letter-spacing:-.03em">Pause code your agent wrote.</div></div>
  <div class="row"><span>heading 600 / 20</span><div style="font-size:20px;font-weight:600">Outer state machine, inner agent script</div></div>
  <div class="row"><span>body 400 / 15</span><div style="font-size:15px">Your agent writes one script and turns off. Your outer state machine gates every side effect and saves the stack to SQLite.</div></div>
  <div class="row"><span>emphasis 500 / 14</span><div><span style="font-weight:500">0 LLM tokens while paused.</span> Approve a deploy hours later and it resumes on the exact same line.</div></div>
  <div class="row"><span>mono 400 / 13</span><div style="font:400 13px var(--mono)">const gate = await tool("approve", { target: "production" });</div></div>
</section>

<section>
  <h2>Patterns</h2>
  <p class="lede">Subtle isometric cube and facet textures at 5–6% opacity for hero backdrops, OG images, and empty states. Never place behind body text.</p>
  <div class="grid g2">
    <div class="tile ink pat" style="background:#141312 url(patterns/iso-dark.svg)"><small>iso-dark.svg</small></div>
    <div class="tile paper pat" style="background:#ffffff url(patterns/iso-light.svg)"><small>iso-light.svg</small></div>
    <div class="tile ink pat" style="background:#141312 url(patterns/facets-dark.svg)"><small>facets-dark.svg</small></div>
    <div class="tile paper pat" style="background:#ffffff url(patterns/facets-light.svg)"><small>facets-light.svg</small></div>
    <div class="tile ink pat" style="background:#141312 url(patterns/dots-dark.svg)"><small>dots-dark.svg</small></div>
    <div class="tile paper pat" style="background:#ffffff url(patterns/dots-light.svg)"><small>dots-light.svg</small></div>
  </div>
  <div class="tile ink pat" style="margin-top:16px;min-height:280px;background:#141312 url(patterns/iso-dark.svg)">
    <div style="text-align:center">
      <img src="amber-mark.svg" width="96" alt="" style="margin:0 auto">
      <p style="color:var(--text);font-size:18px;font-weight:600;margin:14px 0 4px">amber</p>
      <p style="color:var(--dim);margin:0">Pause code your agent wrote.</p>
    </div>
    <small>in use: empty state</small>
  </div>
</section>

<section>
  <h2>Social card</h2>
  <p class="lede">1200×630 Open Graph preview card for links on X, GitHub, and Slack.</p>
  <div class="tile raise" style="padding:18px"><img src="amber-social.svg" width="760" alt="amber social preview" style="border-radius:8px"><small>amber-social.svg</small></div>
</section>

<section class="dont">
  <h2>Do not</h2>
  <p class="lede">Keep the isometric cube geometry and amber palette intact.</p>
  <div class="grid g4">
    <div class="tile ink"><span class="x">✕</span><img src="amber-mark.svg" width="110" style="transform:scaleX(1.45)" alt=""><small>stretch</small></div>
    <div class="tile ink"><span class="x">✕</span><img src="amber-mark.svg" width="110" style="transform:rotate(22deg)" alt=""><small>tilt off 30° grid</small></div>
    <div class="tile ink"><span class="x">✕</span><img src="amber-mark.svg" width="110" style="filter:hue-rotate(175deg) saturate(1.8)" alt=""><small>recolour</small></div>
    <div class="tile amber"><span class="x">✕</span><img src="amber-mark.svg" width="110" alt=""><small>3D amber on amber</small></div>
  </div>
</section>

<section>
  <h2>Files</h2>
  <p class="lede">All brand assets live in <code>site/client/public/brand/</code>. Run <code>node scripts/build-brand.mjs</code> to regenerate.</p>
  <table class="files">
    <tr><td><a href="amber-mark.svg" download>amber-mark.svg</a> · <a href="png/amber-mark-512.png" download>png</a></td><td>Primary 3D amber fossil ice-cube mark</td></tr>
    <tr><td><a href="amber-mark-mono.svg" download>amber-mark-mono.svg</a></td><td>Single-colour monochrome mark (<code>currentColor</code>)</td></tr>
    <tr><td><a href="amber-mark-bw-dark.svg" download>amber-mark-bw-dark.svg</a> · <a href="amber-mark-bw-light.svg" download>light</a></td><td>Pure black and pure white monochrome marks</td></tr>
    <tr><td><a href="amber-mark-solid-dark.svg" download>amber-mark-solid-dark.svg</a> · <a href="amber-mark-solid-light.svg" download>light</a></td><td>Solid stamp / inverted monochrome badges</td></tr>
    <tr><td><a href="amber-wordmark-dark.svg" download>amber-wordmark-dark.svg</a> · <a href="amber-wordmark-light.svg" download>light</a></td><td>3D mark + wordmark lockup</td></tr>
    <tr><td><a href="amber-wordmark-mono.svg" download>amber-wordmark-mono.svg</a></td><td>Monochrome wordmark (<code>currentColor</code>)</td></tr>
    <tr><td><a href="amber-lockup-dark.svg" download>amber-lockup-dark.svg</a> · <a href="amber-lockup-light.svg" download>light</a></td><td>Mark, wordmark, and tagline</td></tr>
    <tr><td><a href="amber-icon.svg" download>amber-icon.svg</a> · <a href="amber-icon-light.svg" download>light</a> · <a href="png/icon-512.png" download>512 png</a></td><td>App icons (dark and light tiles)</td></tr>
    <tr><td><a href="amber-icon-maskable.svg" download>amber-icon-maskable.svg</a> · <a href="png/maskable-512.png" download>512 png</a></td><td>Android / iOS safe-zone maskable icon</td></tr>
    <tr><td><a href="amber-favicon.svg" download>amber-favicon.svg</a> · <a href="png/favicon-16.png" download>16 png</a></td><td>Simplified 16px/32px browser tab icon</td></tr>
    <tr><td><a href="amber-social.svg" download>amber-social.svg</a> · <a href="png/amber-social.png" download>png</a></td><td>1200×630 Open Graph social card</td></tr>
    <tr><td><a href="construction.svg" download>construction.svg</a></td><td>Isometric geometry and construction grid</td></tr>
    <tr><td><a href="tokens.json" download>tokens.json</a></td><td>Colour and typography tokens (JSON)</td></tr>
  </table>
</section>
</div>
</body>
</html>`;

const files = [
	["amber-mark.svg", mark3d()],
	["amber-mark-mono.svg", markMono("currentColor")],
	["amber-mark-bw-dark.svg", markMono("#141312")],
	["amber-mark-bw-light.svg", markMono("#F5F3EF")],
	["amber-mark-solid-dark.svg", markSolidMono("#141312", "#FFFFFF")],
	["amber-mark-solid-light.svg", markSolidMono("#F5F3EF", "#141312")],
	["amber-wordmark-dark.svg", wordmark({ theme: "dark" })],
	["amber-wordmark-light.svg", wordmark({ theme: "light" })],
	["amber-wordmark-mono.svg", wordmark({ theme: "dark", mono: true })],
	["amber-wordmark-mono-light.svg", wordmark({ theme: "dark", mono: true }).replaceAll("currentColor", "#F5F3EF")],
	["amber-lockup-dark.svg", wordmark({ theme: "dark", tagline: true })],
	["amber-lockup-light.svg", wordmark({ theme: "light", tagline: true })],
	["amber-icon.svg", appIcon({ bg: "#141312", rx: 112, scale: 0.78 })],
	["amber-icon-light.svg", appIcon({ bg: "#FFFFFF", rx: 112, scale: 0.78 })],
	["amber-icon-maskable.svg", appIcon({ bg: "#141312", rx: 0, scale: 0.68 })],
	["amber-favicon.svg", faviconSvg()],
	["amber-social.svg", socialSvg()],
	["construction.svg", constructionSvg()],
	["patterns/iso-dark.svg", patternIsometric("#FDE68A", 0.06)],
	["patterns/iso-light.svg", patternIsometric("#171717", 0.06)],
	["patterns/facets-dark.svg", patternFacets("#FBBF24", 0.07)],
	["patterns/facets-light.svg", patternFacets("#171717", 0.06)],
	["patterns/dots-dark.svg", patternDots("#FDE68A", 0.1)],
	["patterns/dots-light.svg", patternDots("#171717", 0.08)],
	["tokens.json", `${JSON.stringify(tokens, null, 2)}\n`],
	["index.html", html],
];

for (const [name, content] of files) {
	writeFileSync(join(OUT, name), content);
}

console.log(`Generated ${files.length} brand files in ${OUT}`);
