import { describe, expect, it } from "vitest";
import {
  actionsToPad,
  nextPick,
  sanitizeActions,
  toTokenAction,
  tokensAround,
  type CraftingAction,
} from "../src/core/actions";

const plain = (s: string) => s.replace(/<[^>]*>/g, "");

const crafting = (over: Partial<CraftingAction> = {}): CraftingAction => ({
  recipeUuid: "Item.r",
  name: "Skin",
  img: "skin.webp",
  check: "<b>Survival</b>:dc 16",
  atOnce: true,
  ready: true,
  picks: [],
  readyWithPicks: true,
  ...over,
});

describe("toTokenAction", () => {
  it("starts from the mobile when at once and ready, the check as text", () => {
    expect(toTokenAction(crafting(), plain)).toEqual({
      recipeUuid: "Item.r",
      name: "Skin",
      img: "skin.webp",
      check: "Survival:dc 16",
      startable: true,
      picks: [],
    });
  });
  it("needs the crafting window when not at once, or something is missing", () => {
    expect(toTokenAction(crafting({ atOnce: false }), plain).startable).toBe(false);
    expect(toTokenAction(crafting({ ready: false, readyWithPicks: false }), plain).startable).toBe(false);
  });
  it("with picks it can start once they are picked (crafting 5.5.1)", () => {
    const picks = [
      {
        step: 0,
        options: [
          { index: 0, check: "<i>Survival</i>" },
          { index: 1, check: "Medicine" },
        ],
      },
    ];
    const a = toTokenAction(crafting({ ready: false, readyWithPicks: true, picks }), plain);
    expect(a.startable).toBe(true);
    expect(a.picks).toEqual([
      {
        step: 0,
        options: [
          { index: 0, check: "Survival" },
          { index: 1, check: "Medicine" },
        ],
      },
    ]);
  });
  it("crafting 5.5.0 without picks: ready decides", () => {
    const { picks, readyWithPicks, ...old } = crafting({ ready: false });
    expect(toTokenAction(old, plain).startable).toBe(false);
  });
});

describe("tokensAround", () => {
  const cell = 100;
  const origin = { x: 150, y: 150 }; // the character on cell (1,1)
  it("finds a token on a neighbour cell", () => {
    const wolf = { x: 200, y: 100, w: 100, h: 100 };
    expect(tokensAround(origin, cell, [wolf])).toEqual([{ dir: [1, 0], tokens: [wolf] }]);
  });
  it("a big token shows on every neighbour cell it covers", () => {
    const dragon = { x: 200, y: 0, w: 200, h: 200 };
    expect(tokensAround(origin, cell, [dragon]).map((d) => d.dir)).toEqual([
      [1, -1],
      [1, 0],
    ]);
  });
  it("ignores tokens further away", () => {
    expect(tokensAround(origin, cell, [{ x: 300, y: 100, w: 100, h: 100 }])).toEqual([]);
  });
});

describe("actionsToPad", () => {
  it("turns the directions for a player at the top", () => {
    const dirs = [{ dir: [1, 0] as [number, number], targets: [] }];
    expect(actionsToPad(dirs, "top")[0].dir).toEqual([-1, 0]);
  });
});

describe("sanitizeActions", () => {
  const good = {
    dir: [0, 1],
    targets: [
      {
        tokenUuid: "Scene.s.Token.t",
        name: "Wolf",
        img: "wolf.webp",
        actions: [{ recipeUuid: "Item.r", name: "Skin", img: "", check: "Survival", startable: true, picks: [] }],
      },
    ],
  };
  it("keeps what fits", () => {
    expect(sanitizeActions([good])).toEqual([good]);
  });
  it("drops bad directions, targets without actions and junk", () => {
    expect(sanitizeActions("x")).toEqual([]);
    expect(
      sanitizeActions([
        { ...good, dir: [0, 0] },
        { ...good, dir: [2, 0] },
      ]),
    ).toEqual([]);
    expect(sanitizeActions([{ dir: [1, 1], targets: [{ ...good.targets[0], actions: [] }] }])).toEqual([]);
    expect(sanitizeActions([{ dir: [1, 1], targets: [{ name: "no uuid", actions: [] }] }])).toEqual([]);
  });
  it("startable only when it says true", () => {
    const raw = [{ ...good, targets: [{ ...good.targets[0], actions: [{ recipeUuid: "Item.r", startable: "yes" }] }] }];
    expect(sanitizeActions(raw)[0].targets[0].actions[0].startable).toBe(false);
  });
});

describe("nextPick", () => {
  const picks = [
    { step: 0, options: [{ index: 0, check: "a" }] },
    { step: 2, options: [{ index: 0, check: "b" }] },
  ];
  it("asks the steps in order until all are picked", () => {
    expect(nextPick(picks, {})?.step).toBe(0);
    expect(nextPick(picks, { 0: 1 })?.step).toBe(2);
    expect(nextPick(picks, { 0: 1, 2: 0 })).toBeUndefined();
  });
});
