/**
 * Changing hit points and hit dice on the mobile's sheet: double-tap a bar, keep the finger down, slide sideways.
 * Pure logic (no Foundry globals), so it can be unit tested.
 */

/** How far the finger slides (CSS pixels) for one point. */
export const SLIDE_STEP_PX = 12;

/** Points for a slide of dx pixels: right adds, left subtracts. */
export function slideSteps(dx: number, step = SLIDE_STEP_PX): number {
  return Math.trunc(dx / step) + 0; // + 0: no -0
}

export interface Hp {
  value: number;
  /** the maximum the value may reach (dnd5e: effectiveMax) */
  max: number;
  temp: number;
}

/** What a change of hit points does: down like damage (temporary hit points first), up like healing (up to max). */
export interface HpChange {
  value: number;
  temp: number;
  /** what was taken from the temporary hit points and from the hit points (down), or healed (up) */
  fromTemp: number;
  fromValue: number;
}

export function changeHp(hp: Hp, delta: number): HpChange {
  const value = Math.max(0, hp.value);
  const temp = Math.max(0, hp.temp || 0);
  if (delta >= 0) {
    const next = Math.max(value, Math.min(Math.max(hp.max, 0), value + delta));
    return { value: next, temp, fromTemp: 0, fromValue: next - value };
  }
  const damage = -delta;
  const fromTemp = Math.min(temp, damage);
  const fromValue = Math.min(value, damage - fromTemp);
  return { value: value - fromValue, temp: temp - fromTemp, fromTemp, fromValue };
}

/** Temporary hit points: never below 0. */
export function changeTemp(temp: number, delta: number): number {
  return Math.max(0, (temp || 0) + delta);
}

/** One class's hit dice. faces: 10 for d10. */
export interface HitDiceClass {
  id: string;
  faces: number;
  max: number;
  spent: number;
}

export interface HitDiceChange {
  /** the new spent count per class that changed */
  spent: Record<string, number>;
  /** dice spent (negative) or regained (positive) per die size, e.g. { 10: -1 } */
  byFaces: Record<number, number>;
  /** how many were really changed (fewer than asked when there are no more to spend or regain) */
  done: number;
  value: number;
  max: number;
}

/**
 * Spend (delta < 0) or regain (delta > 0) hit dice, one at a time: spending takes the largest die that is left,
 * regaining gives back the largest spent one (as dnd5e's long rest). Only the count changes, nothing is rolled.
 */
export function changeHitDice(classes: HitDiceClass[], delta: number): HitDiceChange {
  const state = classes.map((c) => ({ ...c, spent: Math.min(Math.max(0, c.spent), Math.max(0, c.max)) }));
  const byLargest = [...state].sort((a, b) => b.faces - a.faces);
  const byFaces: Record<number, number> = {};
  let done = 0;
  for (let i = 0; i < Math.abs(delta); i++) {
    const cls = delta < 0 ? byLargest.find((c) => c.spent < c.max) : byLargest.find((c) => c.spent > 0);
    if (!cls) break;
    cls.spent += delta < 0 ? 1 : -1;
    byFaces[cls.faces] = (byFaces[cls.faces] ?? 0) + (delta < 0 ? -1 : 1);
    done++;
  }
  const spent: Record<string, number> = {};
  state.forEach((c, i) => {
    if (c.spent !== classes[i].spent) spent[c.id] = c.spent;
  });
  const max = state.reduce((n, c) => n + Math.max(0, c.max), 0);
  const value = state.reduce((n, c) => n + Math.max(0, c.max) - c.spent, 0);
  return { spent, byFaces, done: delta < 0 ? -done : done, value, max };
}
