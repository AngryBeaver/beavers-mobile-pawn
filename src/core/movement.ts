/**
 * Movement budgets for the GM's "strict" mode. Pure logic, no Foundry globals, so it can be unit tested.
 *
 * free: nobody is limited (the module's normal behaviour). strict: every character has a number of cells it may
 * walk from the mobile; the GM sees what each one used and can freeze it (no moves at all) or free it (no limit).
 * Every cell is one move, diagonals included.
 */

export const MOVE_MODES = ["free", "strict"] as const;
export type MoveMode = (typeof MOVE_MODES)[number];

/** limited: may walk until `used` reaches `limit`. frozen: may not walk. free: may walk without a limit. */
export const MOVE_STATES = ["limited", "frozen", "free"] as const;
export type MoveState = (typeof MOVE_STATES)[number];

export interface MoveEntry {
  /** Cells walked since the last reset. */
  used: number;
  limit: number;
  state: MoveState;
}
export type MoveBudgets = Record<string, MoveEntry>;

const count = (v: unknown, fallback: number) =>
  typeof v === "number" && Number.isFinite(v) && v >= 0 ? Math.floor(v) : fallback;

/** Settings come from JSON the GM (or an older module version) wrote, so never trust the shape. */
export function normalizeBudgets(raw: unknown, defaultLimit: number): MoveBudgets {
  const out: MoveBudgets = {};
  if (!raw || typeof raw !== "object") return out;
  for (const [actorId, value] of Object.entries(raw as Record<string, any>)) {
    if (!value || typeof value !== "object") continue;
    out[actorId] = {
      used: count(value.used, 0),
      limit: count(value.limit, defaultLimit),
      state: MOVE_STATES.includes(value.state) ? value.state : "limited",
    };
  }
  return out;
}

/** The actor's entry, or a fresh one with the default limit. */
export function entryOf(budgets: MoveBudgets, actorId: string, defaultLimit: number): MoveEntry {
  return budgets[actorId] ?? { used: 0, limit: defaultLimit, state: "limited" };
}

/** How many cells the actor may still walk. Infinity when nothing limits it. */
export function stepsLeft(mode: MoveMode, entry: MoveEntry): number {
  if (mode !== "strict" || entry.state === "free") return Infinity;
  if (entry.state === "frozen") return 0;
  return Math.max(0, entry.limit - entry.used);
}

/** A copy of the budgets with `change` applied to the given actors' entries. */
export function withEntries(
  budgets: MoveBudgets,
  actorIds: string[],
  defaultLimit: number,
  change: (entry: MoveEntry) => Partial<MoveEntry>,
): MoveBudgets {
  const out = { ...budgets };
  for (const id of actorIds) {
    const entry = entryOf(budgets, id, defaultLimit);
    out[id] = { ...entry, ...change(entry) };
  }
  return out;
}

/**
 * What a global button (freeze all / free all) does: put everyone in `state`, or back to limited when everyone is
 * already in it, so the same button switches it off again. The per-actor buttons work the same way.
 */
export function toggledState(current: MoveState[], state: MoveState): MoveState {
  return current.length && current.every((s) => s === state) ? "limited" : state;
}
