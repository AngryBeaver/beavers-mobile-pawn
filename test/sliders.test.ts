import { describe, expect, it } from "vitest";
import { changeHitDice, changeHp, changeTemp, slideSteps } from "../src/core/sliders";

describe("slideSteps", () => {
  it("one point per step, right adds, left subtracts, no -0", () => {
    expect(slideSteps(0)).toBe(0);
    expect(slideSteps(11)).toBe(0);
    expect(slideSteps(12)).toBe(1);
    expect(slideSteps(-25)).toBe(-2);
    expect(Object.is(slideSteps(-5), 0)).toBe(true);
  });
});

describe("changeHp", () => {
  const hp = { value: 30, max: 41, temp: 5 };
  it("down: the temporary hit points go first", () => {
    expect(changeHp(hp, -7)).toEqual({ value: 28, temp: 0, fromTemp: 5, fromValue: 2 });
    expect(changeHp(hp, -3)).toEqual({ value: 30, temp: 2, fromTemp: 3, fromValue: 0 });
  });
  it("down: never below 0", () => {
    expect(changeHp(hp, -100)).toEqual({ value: 0, temp: 0, fromTemp: 5, fromValue: 30 });
  });
  it("up: heals up to max, the temporary hit points stay", () => {
    expect(changeHp(hp, 4)).toEqual({ value: 34, temp: 5, fromTemp: 0, fromValue: 4 });
    expect(changeHp(hp, 50)).toEqual({ value: 41, temp: 5, fromTemp: 0, fromValue: 11 });
  });
  it("above max already (e.g. max lowered): healing does not take it down", () => {
    expect(changeHp({ value: 45, max: 41, temp: 0 }, 3).value).toBe(45);
  });
});

describe("changeTemp", () => {
  it("never below 0", () => {
    expect(changeTemp(5, 3)).toBe(8);
    expect(changeTemp(5, -9)).toBe(0);
    expect(changeTemp(0, 4)).toBe(4);
  });
});

describe("changeHitDice", () => {
  const classes = [
    { id: "cleric", faces: 8, max: 3, spent: 1 },
    { id: "fighter", faces: 10, max: 2, spent: 0 },
  ];
  it("spending takes the largest die left", () => {
    const r = changeHitDice(classes, -3);
    expect(r.spent).toEqual({ fighter: 2, cleric: 2 });
    expect(r.byFaces).toEqual({ 10: -2, 8: -1 });
    expect(r).toMatchObject({ done: -3, value: 1, max: 5 });
  });
  it("regaining gives back the largest spent die", () => {
    const r = changeHitDice([{ ...classes[0] }, { ...classes[1], spent: 1 }], 1);
    expect(r.spent).toEqual({ fighter: 0 });
    expect(r.byFaces).toEqual({ 10: 1 });
  });
  it("stops when nothing is left to spend or regain", () => {
    expect(changeHitDice(classes, -10)).toMatchObject({ done: -4, value: 0 });
    expect(changeHitDice(classes, 10)).toMatchObject({ done: 1, value: 5, spent: { cleric: 0 } });
  });
  it("nothing asked, nothing changed", () => {
    expect(changeHitDice(classes, 0)).toMatchObject({ done: 0, spent: {}, value: 4, max: 5 });
  });
});
