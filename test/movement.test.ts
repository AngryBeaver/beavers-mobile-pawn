import { describe, expect, it } from "vitest";
import { entryOf, normalizeBudgets, stepsLeft, toggledState, withEntries } from "../src/core/movement";

describe("normalizeBudgets", () => {
  it("survives garbage", () => {
    expect(normalizeBudgets(null, 6)).toEqual({});
    expect(normalizeBudgets({ a: 5, b: null }, 6)).toEqual({});
  });
  it("repairs bad fields", () => {
    expect(normalizeBudgets({ a: { used: -3, limit: "x", state: "asleep" } }, 6)).toEqual({
      a: { used: 0, limit: 6, state: "limited" },
    });
    expect(normalizeBudgets({ a: { used: 2.7, limit: 4, state: "frozen" } }, 6)).toEqual({
      a: { used: 2, limit: 4, state: "frozen" },
    });
  });
});

describe("stepsLeft", () => {
  const e = (used: number, limit: number, state: any = "limited") => ({ used, limit, state });
  it("never limits in free mode", () => {
    expect(stepsLeft("free", e(10, 6, "frozen"))).toBe(Infinity);
  });
  it("counts down to zero in strict mode", () => {
    expect(stepsLeft("strict", e(2, 6))).toBe(4);
    expect(stepsLeft("strict", e(9, 6))).toBe(0);
  });
  it("frozen and free override the limit", () => {
    expect(stepsLeft("strict", e(0, 6, "frozen"))).toBe(0);
    expect(stepsLeft("strict", e(99, 6, "free"))).toBe(Infinity);
  });
});

describe("withEntries", () => {
  it("creates missing entries with the default limit and leaves others alone", () => {
    const before = { a: { used: 3, limit: 5, state: "limited" as const } };
    const after = withEntries(before, ["a", "b"], 6, (x) => ({ used: x.used + 1 }));
    expect(after).toEqual({
      a: { used: 4, limit: 5, state: "limited" },
      b: { used: 1, limit: 6, state: "limited" },
    });
    expect(before.a.used).toBe(3);
    expect(entryOf(after, "c", 6)).toEqual({ used: 0, limit: 6, state: "limited" });
  });
});

describe("toggledState", () => {
  it("sets the state unless everyone already has it", () => {
    expect(toggledState(["limited", "frozen"], "frozen")).toBe("frozen");
    expect(toggledState(["frozen", "frozen"], "frozen")).toBe("limited");
    expect(toggledState(["free"], "frozen")).toBe("frozen");
    expect(toggledState([], "free")).toBe("free");
  });
});
