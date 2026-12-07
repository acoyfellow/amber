import { Option } from "effect";
import { describe, expect, test } from "vitest";
import { dungeonDataUri, dungeonSvg, parseDungeonState, TITLE_STATE } from "./art";

describe("dungeon pixel art", () => {
	test("renders title scene before the game starts", () => {
		const svg = dungeonSvg(TITLE_STATE);

		expect(svg).toContain("AMBER DUNGEON");
		expect(svg).toContain("1 WHILE LOOP");
	});

	test("parses combat, inventory, and kills from story logs and prompt", () => {
		const lines = [
			"You wake at the top of a staircase that goes down a long way.",
			"~ Floor 1 ~",
			"Inside: a sword. Your hits land harder.",
			"~ Floor 2 ~",
			"A goblin blocks the corridor, sharpening a spoon.",
			"The goblin hits you for 2.",
		];

		const state = parseDungeonState(lines, Option.some("The goblin has 3 hp. You have 8."), 2, 3, Option.none());

		expect(state.floor).toBe(2);
		expect(state.hp).toBe(8);
		expect(state.hasSword).toBe(true);
		expect(state.scene).toBe("goblin");
		expect(state.enemyHp).toBe(3);
		expect(state.enemyMaxHp).toBe(5);
		expect(state.kills).toBe(2);
		expect(state.hurt).toBe(true);

		const svg = dungeonSvg(state);

		expect(svg).toContain("DO#3 · 2K");
		expect(svg).toContain("8/10");
		expect(dungeonDataUri(state).startsWith("data:image/svg+xml;charset=utf-8,")).toBe(true);
	});

	test("renders victory and defeat from finished results", () => {
		const win = parseDungeonState(
			["At the bottom: a dragon. Very awake.", "You slew the dragon."],
			Option.none(),
			1,
			2,
			Option.some(JSON.stringify({ ending: "You slew the dragon.", floor: 5, hp: 6, gold: 19, slain: 3, items: ["sword", "luck"] })),
		);

		expect(win.scene).toBe("victory");
		expect(win.gold).toBe(19);
		expect(win.hasLuck).toBe(true);

		const loss = parseDungeonState(
			["You died in the dark."],
			Option.none(),
			0,
			1,
			Option.some(JSON.stringify({ ending: "You died in the dark.", floor: 3, hp: 0, gold: 4, slain: 1, items: [] })),
		);

		expect(loss.scene).toBe("defeat");
		expect(dungeonSvg(loss)).toContain("F3/5");
	});
});
