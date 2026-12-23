import { describe, expect, it } from "vitest";
import { FAN_FIRST_ARC, FAN_RING, fanHit, fanLayout } from "../src/core/fan";

const dist = (a: { x: number; y: number }, b: { x: number; y: number }) => Math.hypot(a.x - b.x, a.y - b.y);

describe("fanLayout", () => {
  it("spreads the rings beyond the cell, away from the character", () => {
    // character at (4,6), the cell above it
    const { centres } = fanLayout([4, 6], [4, 5], 3, 9, 12);
    expect(centres).toHaveLength(3);
    for (const c of centres) expect(c.y).toBeLessThan(5.5); // further up than the cell's centre
    expect(centres[1].x).toBeCloseTo(4.5); // the middle one straight away
  });
  it("keeps the rings apart and off the cell itself", () => {
    const { centres } = fanLayout([4, 6], [5, 5], 5, 9, 12);
    for (let i = 0; i < centres.length; i++) {
      expect(dist(centres[i], { x: 5.5, y: 5.5 })).toBeGreaterThan(0.5 + FAN_RING - 0.01);
      for (let j = i + 1; j < centres.length; j++) expect(dist(centres[i], centres[j])).toBeGreaterThan(2 * FAN_RING);
    }
  });
  it("puts more than five on a second, wider arc", () => {
    const { centres } = fanLayout([4, 6], [4, 5], 8, 9, 12);
    const near = centres.slice(0, FAN_FIRST_ARC).map((c) => dist(c, { x: 4.5, y: 5.5 }));
    const far = centres.slice(FAN_FIRST_ARC).map((c) => dist(c, { x: 4.5, y: 5.5 }));
    expect(Math.max(...near)).toBeLessThan(Math.min(...far));
  });
  it("swings round at the edge of the pad, never onto the character", () => {
    // character on the top row, the cell to its upper... none: the cell right of it at the top edge
    const { centres } = fanLayout([0, 0], [1, 0], 3, 9, 12);
    for (const c of centres) {
      expect(c.x).toBeGreaterThanOrEqual(FAN_RING);
      expect(c.y).toBeGreaterThanOrEqual(FAN_RING);
      expect(dist(c, { x: 0.5, y: 0.5 })).toBeGreaterThanOrEqual(0.5 + FAN_RING);
    }
  });
  it("swings round in a corner", () => {
    const { centres } = fanLayout([1, 1], [0, 0], 4, 9, 12);
    for (const c of centres) {
      expect(c.x).toBeGreaterThanOrEqual(FAN_RING);
      expect(c.y).toBeGreaterThanOrEqual(FAN_RING);
      expect(dist(c, { x: 1.5, y: 1.5 })).toBeGreaterThanOrEqual(0.5 + FAN_RING);
    }
  });
});

describe("fanHit", () => {
  const layout = fanLayout([4, 6], [4, 5], 3, 9, 12);
  it("finds the ring under the finger", () => {
    layout.centres.forEach((c, i) => expect(fanHit(layout, { x: c.x + 0.1, y: c.y })).toBe(i));
  });
  it("nothing between or away from the rings", () => {
    expect(fanHit(layout, { x: 4.5, y: 5.5 })).toBeUndefined();
    expect(fanHit(layout, { x: 0.5, y: 0.5 })).toBeUndefined();
  });
});
