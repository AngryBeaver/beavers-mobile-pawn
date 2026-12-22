/**
 * Pure logic for the actions on tokens next to the character (Beaver's Crafting's token context, e.g. looting a body).
 * No Foundry globals in here so it can be unit tested.
 *
 * The table asks crafting which recipes the character can start on each token in the 8 neighbour cells, the phone
 * shows a marker on those cells and starts a chosen one itself (the player owns the character, the table does not).
 */

import { NEIGHBOURS } from "./doors.js";
import type { Cell } from "./path.js";
import { fromTable, type Seat } from "./seat.js";

/** A check step whose alternatives the player picks first, e.g. Survival or Medicine (crafting 5.5.1). */
export interface ActionPick {
  step: number;
  options: { index: number; check: string }[];
}

/** One recipe the character can start on a token. check: plain text, e.g. "Survival:dc 16"; empty: no check. */
export interface TokenAction {
  recipeUuid: string;
  name: string;
  img: string;
  check: string;
  /** It can be started from the mobile: "at once", and nothing is missing once the picks are made. */
  startable: boolean;
  picks: ActionPick[];
}

/** A token next to the character with what can be done on it. */
export interface ActionTarget {
  tokenUuid: string;
  name: string;
  img: string;
  actions: TokenAction[];
}

/** The targets in one neighbour direction. */
export interface ActionDir {
  dir: Cell;
  targets: ActionTarget[];
}

/** What the table reads from crafting's tokenActions (crafting 5.5.1). */
export interface CraftingAction {
  recipeUuid: string;
  name: string;
  img: string;
  check: string;
  atOnce: boolean;
  ready: boolean;
  picks?: { step: number; options: { index: number; check: string }[] }[];
  readyWithPicks?: boolean;
}

/** A crafting token action as the phone gets it. htmlToText: the check is html (the system draws it). */
export function toTokenAction(a: CraftingAction, htmlToText: (html: string) => string): TokenAction {
  const picks = (a.picks ?? []).map((p) => ({
    step: p.step,
    options: p.options.map((o) => ({ index: o.index, check: htmlToText(o.check) })),
  }));
  const ready = picks.length ? !!a.readyWithPicks : a.ready;
  return {
    recipeUuid: a.recipeUuid,
    name: a.name,
    img: a.img,
    check: htmlToText(a.check),
    startable: a.atOnce && ready,
    picks,
  };
}

interface Rect {
  x: number;
  y: number;
  w: number;
  h: number;
}

/**
 * Which tokens stand on each neighbour cell: those whose area holds that cell's centre. A big token next to the
 * character shows on every neighbour cell it covers. In scene pixels; the character's token centre is `origin`.
 */
export function tokensAround<T extends Rect>(origin: { x: number; y: number }, cell: number, tokens: T[]) {
  return NEIGHBOURS.map((dir) => {
    const px = origin.x + dir[0] * cell;
    const py = origin.y + dir[1] * cell;
    return { dir, tokens: tokens.filter((t) => px > t.x && px < t.x + t.w && py > t.y && py < t.y + t.h) };
  }).filter((d) => d.tokens.length);
}

/** The table's directions turned into what the player sees on the phone. */
export function actionsToPad(dirs: ActionDir[], seat: Seat): ActionDir[] {
  return dirs.map((d) => ({ ...d, dir: fromTable(d.dir, seat) }));
}

const str = (v: unknown, max = 500) => (typeof v === "string" ? v.slice(0, max) : "");

/** Validate untrusted network input. Drops what does not fit. */
export function sanitizeActions(raw: unknown): ActionDir[] {
  if (!Array.isArray(raw)) return [];
  const out: ActionDir[] = [];
  for (const a of raw.slice(0, NEIGHBOURS.length)) {
    const d = a?.dir;
    if (!Array.isArray(d) || !Number.isInteger(d[0]) || !Number.isInteger(d[1])) continue;
    if (Math.abs(d[0]) > 1 || Math.abs(d[1]) > 1 || (d[0] === 0 && d[1] === 0)) continue;
    const targets: ActionTarget[] = [];
    for (const t of Array.isArray(a.targets) ? a.targets.slice(0, 10) : []) {
      if (typeof t?.tokenUuid !== "string" || !Array.isArray(t.actions)) continue;
      const actions: TokenAction[] = [];
      for (const x of t.actions.slice(0, 30)) {
        if (typeof x?.recipeUuid !== "string") continue;
        const picks: ActionPick[] = [];
        for (const p of Array.isArray(x.picks) ? x.picks.slice(0, 10) : []) {
          if (!Number.isInteger(p?.step) || !Array.isArray(p.options)) continue;
          const options = p.options
            .slice(0, 10)
            .filter((o: any) => Number.isInteger(o?.index))
            .map((o: any) => ({ index: o.index, check: str(o.check) }));
          if (options.length) picks.push({ step: p.step, options });
        }
        actions.push({
          recipeUuid: x.recipeUuid,
          name: str(x.name, 200),
          img: str(x.img),
          check: str(x.check),
          startable: x.startable === true,
          picks,
        });
      }
      if (actions.length) targets.push({ tokenUuid: t.tokenUuid, name: str(t.name, 200), img: str(t.img), actions });
    }
    if (targets.length) out.push({ dir: [d[0], d[1]], targets });
  }
  return out;
}

/** Checks picked so far (step -> option index): the next step to pick, or undefined when every step is picked. */
export function nextPick(picks: ActionPick[], picked: Record<number, number>): ActionPick | undefined {
  return picks.find((p) => !(p.step in picked));
}
