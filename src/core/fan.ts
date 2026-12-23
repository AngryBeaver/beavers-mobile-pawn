/**
 * The fan on the pad: when one neighbour cell holds more than one thing (a door and bodies, several bodies), small
 * rings spread on an arc just beyond that cell, away from the character, and the player slides onto one.
 * Pure geometry, in pad cells (cell N spans [N, N+1)), so it can be unit tested.
 */

import type { Point } from "./doors.js";
import type { Cell } from "./path.js";

/** Ring radius, in cells. */
export const FAN_RING = 0.42;
/** Rings on the first arc, the rest go on a second, wider one. */
export const FAN_FIRST_ARC = 5;
const ARC_RADIUS = [1.25, 2.2];
const GAP = 0.95; // distance between ring centres along an arc, in cells
/** A ring counts as hit a little beyond its edge: fingers are wider than the ring. */
const HIT = 1.15;

/** Where the rings of a fan go, in pad cells. */
export interface FanLayout {
  centres: Point[];
  radius: number;
}

/**
 * The ring centres for `n` things on the neighbour cell `cell` of the touched cell `start`. The arc points away from
 * the character; near an edge of the pad (cols x rows) it swings round, in a corner it also widens, until every ring
 * fits and none sits on the character's own cell.
 */
export function fanLayout(start: Cell, cell: Cell, n: number, cols: number, rows: number): FanLayout {
  const cx = cell[0] + 0.5;
  const cy = cell[1] + 0.5;
  const base = Math.atan2(cell[1] - start[1], cell[0] - start[0]);
  const own = { x: start[0] + 0.5, y: start[1] + 0.5 };
  const at = (heading: number, wider: number) => {
    const out: Point[] = [];
    let left = n;
    for (let arc = 0; left > 0; arc++) {
      const radius = ARC_RADIUS[Math.min(arc, ARC_RADIUS.length - 1)] + Math.max(0, arc - 1) * GAP + wider;
      const count = arc === 0 ? Math.min(left, FAN_FIRST_ARC) : left;
      const step = GAP / radius;
      for (let i = 0; i < count; i++) {
        const a = heading + (i - (count - 1) / 2) * step;
        out.push({ x: cx + Math.cos(a) * radius, y: cy + Math.sin(a) * radius });
      }
      left -= count;
    }
    return out;
  };
  const fits = (ps: Point[]) =>
    ps.every(
      (p) =>
        p.x >= FAN_RING &&
        p.x <= cols - FAN_RING &&
        p.y >= FAN_RING &&
        p.y <= rows - FAN_RING &&
        Math.hypot(p.x - own.x, p.y - own.y) >= 0.5 + FAN_RING,
    );
  // straight away first, then swinging further to either side; in a corner a wider arc, past the character's cell
  for (const wider of [0, 0.5, 1, 1.5]) {
    for (let k = 0; k <= 12; k++) {
      for (const sign of k ? [1, -1] : [1]) {
        const centres = at(base + (sign * k * Math.PI) / 12, wider);
        if (fits(centres)) return { centres, radius: FAN_RING };
      }
    }
  }
  return { centres: at(base, 0), radius: FAN_RING };
}

/** The ring under the finger (pad cells), or undefined. The nearest one wins when two are in reach. */
export function fanHit(layout: FanLayout, p: Point): number | undefined {
  let best: number | undefined;
  let dist = layout.radius * HIT;
  layout.centres.forEach((c, i) => {
    const d = Math.hypot(c.x - p.x, c.y - p.y);
    if (d <= dist) {
      dist = d;
      best = i;
    }
  });
  return best;
}
