import { Option, Schema } from "effect";

export type DungeonScene = "title" | "goblin" | "chest" | "fountain" | "merchant" | "wizard" | "dragon" | "stairs" | "victory" | "fled" | "defeat";

export type DungeonState = {
	readonly floor: number;
	readonly hp: number;
	readonly maxHp: number;
	readonly gold: number;
	readonly hasSword: boolean;
	readonly hasPotion: boolean;
	readonly hasLuck: boolean;
	readonly scene: DungeonScene;
	readonly enemyName: Option.Option<string>;
	readonly enemyHp: number;
	readonly enemyMaxHp: number;
	readonly kills: number;
	readonly objects: number;
	readonly spiked: boolean;
	readonly hurt: boolean;
};

const FinishedDungeon = Schema.Struct({
	ending: Schema.String,
	floor: Schema.Number,
	hp: Schema.Number,
	gold: Schema.Number,
	slain: Schema.Number,
	items: Schema.Array(Schema.String),
});

const decodeFinished = Schema.decodeUnknownOption(Schema.fromJsonString(FinishedDungeon));

const enemyMaxHpOf = (name: string, fallback: number): number => {
	if (name === "goblin") return 5;

	if (name === "angry wizard") return 8;

	if (name === "dragon") return 14;

	return fallback;
};

const sceneForEnemy = (name: string): DungeonScene => {
	if (name === "goblin") return "goblin";

	if (name === "angry wizard") return "wizard";

	return "dragon";
};

const sceneFromPrompt = (prompt: string): DungeonScene => {
	if (prompt.includes("goblin")) return "goblin";

	if (prompt.includes("angry wizard")) return "wizard";

	if (prompt.includes("dragon")) return "dragon";

	if (prompt.includes("chest")) return "chest";

	if (prompt.includes("fountain")) return "fountain";

	if (prompt.includes("merchant")) return "merchant";

	return "stairs";
};

const sceneFromEnding = (ending: string): DungeonScene => {
	if (ending.includes("slew")) return "victory";

	if (ending.includes("fled")) return "fled";

	return "defeat";
};

export const TITLE_STATE: DungeonState = {
	floor: 1,
	hp: 10,
	maxHp: 10,
	gold: 0,
	hasSword: true,
	hasPotion: false,
	hasLuck: false,
	scene: "title",
	enemyName: Option.none(),
	enemyHp: 0,
	enemyMaxHp: 0,
	kills: 0,
	objects: 1,
	spiked: false,
	hurt: false,
};

export const parseDungeonState = (
	lines: ReadonlyArray<string>,
	prompt: Option.Option<string>,
	kills: number,
	objects: number,
	finishedResult: Option.Option<string>,
): DungeonState => {
	let floor = 1;
	let hp = 10;
	let maxHp = 10;
	let gold = 0;
	let hasSword = false;
	let hasPotion = false;
	let hasLuck = false;

	for (const line of lines) {
		const floorMatch = /^~ Floor (\d+) ~$|^Floor (\d+) cleared/.exec(line);

		if (floorMatch !== null) floor = Number(floorMatch[1] ?? floorMatch[2] ?? floor);

		if (line.includes("Inside: a sword")) hasSword = true;

		if (line.includes("You buy a potion")) {
			hasPotion = true;
			gold = Math.max(0, gold - 5);
		}

		if (line.includes("You drink the potion")) {
			hasPotion = false;
			hp = maxHp;
		}

		if (line.includes("You feel lucky")) {
			hasLuck = true;
			gold = Math.max(0, gold - 1);
		}

		if (line.includes("Max hp +2")) {
			maxHp += 2;
			hp = maxHp;
		}

		if (line.includes("bites you for 3")) hp = Math.max(0, hp - 3);

		const goldMatch = /(\d+) gold spills out|You find (\d+) gold/.exec(line);

		if (goldMatch !== null) gold += Number(goldMatch[1] ?? goldMatch[2] ?? 0);

		const hitMatch = /hits you for (\d+)|You take (\d+) damage/.exec(line);

		if (hitMatch !== null) hp = Math.max(0, hp - Number(hitMatch[1] ?? hitMatch[2] ?? 0));

		if (line.includes("You rest.")) hp = Math.min(maxHp, hp + 3);
	}

	let scene: DungeonScene = "stairs";
	let enemyName: Option.Option<string> = Option.none();
	let enemyHp = 0;
	let enemyMaxHp = 0;

	Option.match(prompt, {
		onNone: () => undefined,
		onSome: (text) => {
			scene = sceneFromPrompt(text);
			const fightMatch = /^The (goblin|angry wizard|dragon) has (\d+) hp\. You have (\d+)\.$/.exec(text);

			if (fightMatch !== null) {
				const name = fightMatch[1] ?? "goblin";
				scene = sceneForEnemy(name);
				enemyName = Option.some(name);
				enemyHp = Number(fightMatch[2] ?? 0);
				enemyMaxHp = enemyMaxHpOf(name, enemyHp);
				hp = Number(fightMatch[3] ?? hp);
			}

			const clearedMatch = /^Floor (\d+) cleared\. (\d+)\/(\d+) hp, (\d+) gold\.$/.exec(text);

			if (clearedMatch !== null) {
				floor = Number(clearedMatch[1] ?? floor);
				hp = Number(clearedMatch[2] ?? hp);
				maxHp = Number(clearedMatch[3] ?? maxHp);
				gold = Number(clearedMatch[4] ?? gold);
			}

			const merchantMatch = /You have (\d+)\.$/.exec(text);

			if (text.includes("merchant") && merchantMatch !== null) gold = Number(merchantMatch[1] ?? gold);
		},
	});

	const finished = Option.flatMap(finishedResult, decodeFinished);

	Option.match(finished, {
		onNone: () => undefined,
		onSome: (done) => {
			floor = done.floor;
			hp = Math.max(0, done.hp);
			gold = done.gold;
			hasSword = done.items.includes("sword");
			hasPotion = done.items.includes("potion");
			hasLuck = done.items.includes("luck");
			scene = sceneFromEnding(done.ending);
			enemyName = Option.none();
		},
	});

	const recent = lines.slice(-3);
	const spiked = recent.some((line) => line.includes("Spikes shoot out"));
	const hurt = recent.some((line) => /hits you for|You take \d+ damage|bites you/.test(line));

	return { floor, hp, maxHp, gold, hasSword, hasPotion, hasLuck, scene, enemyName, enemyHp, enemyMaxHp, kills, objects, spiked, hurt };
};

const PALETTE = new Map<string, string>([
	["k", "#0f0d0c"],
	["w", "#f8fafc"],
	["s", "#cbd5e1"],
	["m", "#94a3b8"],
	["d", "#475569"],
	["a", "#f59e0b"],
	["y", "#fde047"],
	["o", "#ea580c"],
	["r", "#ef4444"],
	["n", "#991b1b"],
	["g", "#4ade80"],
	["G", "#16a34a"],
	["e", "#14532d"],
	["p", "#a855f7"],
	["P", "#6b21a8"],
	["b", "#38bdf8"],
	["B", "#0284c7"],
	["c", "#a16207"],
	["C", "#713f12"],
	["t", "#fed7aa"],
	["u", "#3b82f6"],
	["U", "#1d4ed8"],
]);

const sprite = (grid: ReadonlyArray<string>, ox: number, oy: number, scale = 1): string => {
	const rects: Array<string> = [];

	for (let row = 0; row < grid.length; row++) {
		const line = grid[row] ?? "";

		for (let col = 0; col < line.length; col++) {
			const code = line[col];

			if (code === undefined || code === ".") continue;

			const fill = PALETTE.get(code);

			if (fill !== undefined) rects.push(`<rect x="${ox + col * scale}" y="${oy + row * scale}" width="${scale}" height="${scale}" fill="${fill}"/>`);
		}
	}

	return rects.join("");
};

const KNIGHT: ReadonlyArray<string> = [
	"....aa......",
	"...aaaa.....",
	"...ssss.....",
	"..ssssss....",
	"..skkkks....",
	"..skyyks....",
	"...ssss.....",
	"..uuuuuu....",
	".suuuuuus...",
	".suuauuus...",
	".muuuuuus...",
	"..uuuuuu....",
	"...cccc.....",
	"...d..d.....",
	"..dd..dd....",
];

const SWORD: ReadonlyArray<string> = [
	"....w",
	"...ws",
	"..ws.",
	".ws..",
	"aa...",
	"ca...",
];

const GOBLIN: ReadonlyArray<string> = [
	"..g......g..",
	".gggGGGGggg.",
	"..GGyGGyGG..",
	"..GGGGGGGG..",
	"...GkkkkG...",
	"..GGGGGGGG..",
	".G.GccccG.s.",
	"...GccccG.s.",
	"...GGGGGGss.",
	"...G....G.s.",
	"..ee....ee..",
];

const CHEST: ReadonlyArray<string> = [
	".kkkkkkkkkk.",
	"kcccccccccck",
	"kcaaaaaaaack",
	"kcCCCCCCCCck",
	"kcckaaaakcck",
	"kcckayyakcck",
	"kCCCCCCCCCCk",
	"kcccccccccck",
	".kkkkkkkkkk.",
];

const FOUNTAIN: ReadonlyArray<string> = [
	".....bb.....",
	"....bwwb....",
	"...b.bb.b...",
	"..b..bb..b..",
	"..s..bb..s..",
	".ssbbbbbbss.",
	"ssbwwbbwwbss",
	"ssbbbbbbbbss",
	".ssssssssss.",
	"..mmmmmmmm..",
	".dddddddddd.",
];

const MERCHANT: ReadonlyArray<string> = [
	"...PPPPPP...",
	"..PPPPPPPP..",
	"..PkkkkkkP..",
	"..PkykkykP..",
	"..PPPPPPPP..",
	".PPPPaaPPPP.",
	".PPPPPPPPPP.",
	"..PPccccPP..r",
	"..PPcCCcPP.rrr",
	"..PPcCCcPP.rrr",
	"..cccccccc.kkk",
];

const WIZARD: ReadonlyArray<string> = [
	".....pp.....",
	"....pppp....",
	"...ppyppp...",
	"..pppppppp..",
	".pppppppppp.",
	"...ktyytk...",
	"...wwwwww...",
	"..PPwwwwPP.b",
	".PPPwwwwPPbwb",
	".PPPwwwwPP.c",
	"..PPPPPPPP.c",
	"..PP....PP.c",
	"..kk....kk.c",
];

const DRAGON: ReadonlyArray<string> = [
	"..n.............yy......",
	".nnn...........rrrr.....",
	".nnnn..rr.....rryrr.....",
	".nnnnnrrrr...rrrrrr.....",
	"..nnnnrrrrr.rrrrrrr.....",
	"..nnnnnrrrrrrrrrrrr.....",
	"...nnnnrrrrryyrrrrkk....",
	"....nnnrrrrrrrrrrr......",
	".....rrrrrrrrrrrrr......",
	"....rrrrrraaaarrrr......",
	"...rrrrrraaaaarrr.......",
	"...rrrrrrrrrrrrrr.......",
	"..rr..rrr....rrr..rr....",
	".rr..nnn......nnn..rr...",
];

const TOMBSTONE: ReadonlyArray<string> = [
	"..mmmmmm..",
	".mssssssm.",
	"msddddddsm",
	"msdsmmsdsm",
	"msddddddsm",
	"msddmmddsm",
	"mssssssssm",
	"dddddddddd",
];

const HEART_FULL: ReadonlyArray<string> = [
	".rr.rr.",
	"rrrrrrr",
	"rrrrrrr",
	".rrrrr.",
	"..rrr..",
	"...r...",
];

const HEART_EMPTY: ReadonlyArray<string> = [
	".dd.dd.",
	"d..d..d",
	"d.....d",
	".d...d.",
	"..d.d..",
	"...d...",
];

const COIN: ReadonlyArray<string> = [
	".aaa.",
	"ayyya",
	"ayaya",
	"ayyya",
	".aaa.",
];

const POTION: ReadonlyArray<string> = [
	".cc.",
	".ss.",
	"rrrr",
	"rrwr",
	"rrrr",
];

const CLOVER: ReadonlyArray<string> = [
	".gg.",
	"gGGg",
	".gg.",
	"..G.",
];

const TORCH: ReadonlyArray<string> = [
	".y.",
	"aya",
	"oao",
	".c.",
	".c.",
	".d.",
];

const backdrop = (dim: boolean): string => {
	const bricks: Array<string> = [];
	const wallFill = dim ? "#12100f" : "#1b1714";
	const brickA = dim ? "#1a1715" : "#251f1b";
	const brickB = dim ? "#161312" : "#2d2621";

	bricks.push(`<rect width="160" height="76" fill="${wallFill}"/>`);

	for (let y = 14; y < 58; y += 6) {
		const offset = ((y / 6) % 2) * 8;

		for (let x = -8; x < 164; x += 16) bricks.push(`<rect x="${x + offset}" y="${y}" width="15" height="5" fill="${(x + y) % 32 === 0 ? brickA : brickB}"/>`);
	}

	bricks.push(`<rect x="0" y="58" width="160" height="18" fill="#171311"/>`);

	for (let x = 0; x < 160; x += 16) bricks.push(`<rect x="${x + 1}" y="60" width="14" height="5" fill="#241e1a"/>`, `<rect x="${x + 5}" y="67" width="14" height="6" fill="#211b18"/>`);

	const glowOpacity = dim ? "0.4" : "1";

	bricks.push(
		`<g opacity="${glowOpacity}" class="glow"><circle cx="15" cy="26" r="18" fill="url(#tg)"/><circle cx="145" cy="26" r="18" fill="url(#tg)"/></g>`,
		`<g class="flame">${sprite(TORCH, 12, 22, 2)}${sprite(TORCH, 142, 22, 2)}</g>`,
	);

	return bricks.join("");
};

const stairsArt = (): string =>
	[
		`<rect x="106" y="24" width="28" height="34" fill="#0d0b0a"/>`,
		`<rect x="104" y="22" width="32" height="4" fill="#475569"/>`,
		`<rect x="104" y="24" width="3" height="34" fill="#475569"/>`,
		`<rect x="133" y="24" width="3" height="34" fill="#475569"/>`,
		`<rect x="108" y="34" width="24" height="4" fill="#332b26"/>`,
		`<rect x="110" y="40" width="20" height="4" fill="#2a231e"/>`,
		`<rect x="112" y="46" width="16" height="4" fill="#221c18"/>`,
		`<rect x="114" y="52" width="12" height="4" fill="#1a1512"/>`,
		`<rect x="118" y="29" width="4" height="2" fill="#f59e0b" class="flame"/>`,
	].join("");

const treasurePile = (): string =>
	[
		`<rect x="104" y="52" width="32" height="6" fill="#a16207"/>`,
		`<rect x="108" y="47" width="24" height="6" fill="#f59e0b"/>`,
		`<rect x="113" y="43" width="14" height="5" fill="#fde047"/>`,
		sprite(COIN, 102, 50, 1),
		sprite(COIN, 134, 49, 1),
		sprite(CHEST, 110, 29, 2),
	].join("");

const enemyBar = (hp: number, maxHp: number): string => {
	const width = 32;
	const ratio = maxHp > 0 ? Math.max(0, Math.min(1, hp / maxHp)) : 0;
	const filled = Math.round(width * ratio);

	return [
		`<rect x="104" y="18" width="${width + 2}" height="5" fill="#0f0d0c"/>`,
		`<rect x="105" y="19" width="${width}" height="3" fill="#3f1d1d"/>`,
		`<rect x="105" y="19" width="${filled}" height="3" fill="#ef4444"/>`,
	].join("");
};

const encounter = (state: DungeonState): string => {
	const shadow = `<rect x="108" y="57" width="24" height="3" fill="#090706" opacity="0.7"/>`;

	if (state.scene === "title") {
		return [
			`<rect x="96" y="57" width="44" height="3" fill="#090706" opacity="0.75"/>`,
			`<g class="bob">${sprite(DRAGON, 94, 30, 2)}</g>`,
			`<rect x="86" y="42" width="6" height="3" fill="#f59e0b" class="flame"/>`,
			`<rect x="82" y="43" width="4" height="2" fill="#fde047" class="flame"/>`,
		].join("");
	}

	if (state.scene === "goblin") return `${shadow}${enemyBar(state.enemyHp, state.enemyMaxHp)}<g class="bob">${sprite(GOBLIN, 108, 36, 2)}</g>`;

	if (state.scene === "chest") return `${shadow}<g class="bob">${sprite(CHEST, 110, 40, 2)}</g>`;

	if (state.scene === "fountain") return `${shadow}<g class="bob">${sprite(FOUNTAIN, 108, 36, 2)}</g>`;

	if (state.scene === "merchant") return `${shadow}<g class="bob">${sprite(MERCHANT, 108, 36, 2)}</g>`;

	if (state.scene === "wizard") return `${shadow}${enemyBar(state.enemyHp, state.enemyMaxHp)}<g class="bob">${sprite(WIZARD, 106, 32, 2)}</g>`;

	if (state.scene === "dragon") {
		return [
			`<rect x="96" y="57" width="44" height="3" fill="#090706" opacity="0.75"/>`,
			enemyBar(state.enemyHp, state.enemyMaxHp),
			`<g class="bob">${sprite(DRAGON, 94, 30, 2)}</g>`,
			`<rect x="86" y="42" width="6" height="3" fill="#f59e0b" class="flame"/>`,
			`<rect x="82" y="43" width="4" height="2" fill="#fde047" class="flame"/>`,
		].join("");
	}

	if (state.scene === "victory") return treasurePile();

	if (state.scene === "defeat") return "";

	return stairsArt();
};

const heroArt = (state: DungeonState): string => {
	const shadow = `<rect x="30" y="57" width="20" height="3" fill="#090706" opacity="0.7"/>`;

	if (state.scene === "defeat") return `${shadow}${sprite(TOMBSTONE, 32, 42, 2)}`;

	const aura =
		state.kills > 0
			? `<g class="glow"><circle cx="40" cy="44" r="20" fill="url(#ag)"/></g><g class="bob"><rect x="26" y="34" width="2" height="2" fill="#fbbf24"/><rect x="52" y="30" width="2" height="2" fill="#fde047"/><rect x="24" y="48" width="2" height="2" fill="#f59e0b"/><rect x="54" y="46" width="2" height="2" fill="#fbbf24"/></g>`
			: "";

	const hurtTint = state.hurt ? `<rect x="30" y="30" width="20" height="26" fill="#ef4444" fill-opacity="0.24"/>` : "";
	const sword = state.hasSword ? sprite(SWORD, 48, 32, 2) : "";
	const crown = state.scene === "victory" ? `<rect x="34" y="23" width="8" height="3" fill="#fde047"/><rect x="34" y="21" width="2" height="2" fill="#f59e0b"/><rect x="37" y="21" width="2" height="2" fill="#f59e0b"/><rect x="40" y="21" width="2" height="2" fill="#f59e0b"/>` : "";

	return `${shadow}${aura}${sprite(KNIGHT, 28, 28, 2)}${sword}${crown}${hurtTint}`;
};

const spikesArt = (spiked: boolean): string =>
	spiked
		? [62, 70, 78, 86].map((x) => `<rect x="${x}" y="53" width="4" height="5" fill="#94a3b8"/><rect x="${x + 1}" y="50" width="2" height="3" fill="#f8fafc"/>`).join("")
		: "";

const hud = (state: DungeonState): string => {
	if (state.scene === "title") {
		return [
			`<rect x="0" y="0" width="160" height="14" fill="#0f0d0c" opacity="0.92"/>`,
			`<rect x="0" y="13" width="160" height="1" fill="#2e2620"/>`,
			`<text x="6" y="9.5" font-family="monospace" font-size="6.5" font-weight="bold" fill="#fbbf24">AMBER DUNGEON</text>`,
			`<text x="154" y="9.5" text-anchor="end" font-family="monospace" font-size="6" fill="#a8a29e">1 WHILE LOOP · 5 FLOORS</text>`,
		].join("");
	}

	const hearts: Array<string> = [];
	const totalHearts = Math.min(6, Math.ceil(state.maxHp / 2));
	const fullHearts = Math.ceil(Math.max(0, state.hp) / 2);

	for (let i = 0; i < totalHearts; i++) hearts.push(sprite(i < fullHearts ? HEART_FULL : HEART_EMPTY, 4 + i * 9, 4, 1));

	const items: Array<string> = [];
	let itemX = 104;

	if (state.hasSword) {
		items.push(sprite(SWORD, itemX, 3, 1));
		itemX += 8;
	}

	if (state.hasPotion) {
		items.push(sprite(POTION, itemX, 4, 1));
		itemX += 7;
	}

	if (state.hasLuck) items.push(sprite(CLOVER, itemX, 5, 1));

	const badge =
		state.kills > 0
			? `<rect x="120" y="2" width="37" height="10" rx="1" fill="#451a03"/><text x="138.5" y="9.2" text-anchor="middle" font-family="monospace" font-size="6" font-weight="bold" fill="#fbbf24">DO#${state.objects} · ${state.kills}K</text>`
			: `<rect x="130" y="2" width="27" height="10" rx="1" fill="#26201c"/><text x="143.5" y="9.2" text-anchor="middle" font-family="monospace" font-size="6" fill="#d6d3d1">F${state.floor}/5</text>`;

	return [
		`<rect x="0" y="0" width="160" height="14" fill="#0f0d0c" opacity="0.92"/>`,
		`<rect x="0" y="13" width="160" height="1" fill="#2e2620"/>`,
		hearts.join(""),
		`<text x="${6 + totalHearts * 9}" y="9.5" font-family="monospace" font-size="6.5" fill="#fca5a5">${state.hp}/${state.maxHp}</text>`,
		sprite(COIN, 80, 4, 1),
		`<text x="87" y="9.5" font-family="monospace" font-size="6.5" fill="#fde047">${state.gold}</text>`,
		items.join(""),
		badge,
	].join("");
};

export const dungeonSvg = (state: DungeonState): string =>
	`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 160 76" shape-rendering="crispEdges"><defs><radialGradient id="tg"><stop offset="0%" stop-color="#f59e0b" stop-opacity="0.34"/><stop offset="55%" stop-color="#f59e0b" stop-opacity="0.10"/><stop offset="100%" stop-color="#f59e0b" stop-opacity="0"/></radialGradient><radialGradient id="ag"><stop offset="0%" stop-color="#fbbf24" stop-opacity="0.28"/><stop offset="60%" stop-color="#f59e0b" stop-opacity="0.08"/><stop offset="100%" stop-color="#f59e0b" stop-opacity="0"/></radialGradient></defs><style>.bob{animation:b 1.4s steps(2,end) infinite}@keyframes b{0%,100%{transform:translateY(0)}50%{transform:translateY(-1.5px)}}.flame{animation:f .7s steps(2,end) infinite}@keyframes f{0%,100%{opacity:1}50%{opacity:.78}}.glow{animation:g 1.1s steps(2,end) infinite}@keyframes g{0%,100%{opacity:1}50%{opacity:.7}}</style>${backdrop(state.scene === "defeat")}${spikesArt(state.spiked)}${heroArt(state)}${encounter(state)}${hud(state)}</svg>`;

export const dungeonDataUri = (state: DungeonState): string => `data:image/svg+xml;charset=utf-8,${encodeURIComponent(dungeonSvg(state))}`;
