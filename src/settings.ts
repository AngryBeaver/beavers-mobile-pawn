import { chooseActorIds, normalizeAssignments, type Assignments } from "./core/assignments.js";
import { MOVE_MODES, normalizeBudgets, type MoveBudgets, type MoveMode } from "./core/movement.js";
import { MODULE_ID } from "./core/protocol.js";

export const S = {
  ASSIGNMENTS: "assignments",
  LAST_ACTOR: "lastActor",
  CANVAS_FLIPPED: "canvasFlipped",
  PAD_COLUMNS: "padColumns",
  MAX_STEPS: "maxSteps",
  STEP_DELAY: "stepDelay",
  MOVE_MODE: "moveMode",
  MOVE_LIMIT: "moveLimit",
  MOVE_BUDGETS: "moveBudgets",
} as const;

export type Role = "phone" | "table" | "off";

/** Fired on every client when the GM saves the role / character assignments. */
export const HOOK_ASSIGNMENTS = `${MODULE_ID}.assignments`;

/** Fired on every client when the movement mode, the default limit or a character's movement budget changes. */
export const HOOK_MOVEMENT = `${MODULE_ID}.movement`;

const EXIT_KEY = `${MODULE_ID}.exited`;

export function registerSettings() {
  game.settings.register(MODULE_ID, S.ASSIGNMENTS, {
    scope: "world",
    config: false,
    type: Object,
    default: {},
    onChange: () => Hooks.callAll(HOOK_ASSIGNMENTS),
  });
  game.settings.register(MODULE_ID, S.LAST_ACTOR, { scope: "client", config: false, type: String, default: "" });
  // "Disable Canvas" is a browser-wide setting (every world, every user of this browser). This remembers that phone
  // mode switched it on, so it can be switched off again when phone mode ends.
  game.settings.register(MODULE_ID, S.CANVAS_FLIPPED, {
    scope: "client",
    config: false,
    type: Boolean,
    default: false,
  });
  game.settings.register(MODULE_ID, S.PAD_COLUMNS, {
    name: "beaversMobilePawn.settings.padColumns.name",
    hint: "beaversMobilePawn.settings.padColumns.hint",
    scope: "client",
    config: true,
    type: Number,
    default: 9,
    range: { min: 5, max: 21, step: 2 },
  });
  game.settings.register(MODULE_ID, S.MAX_STEPS, {
    name: "beaversMobilePawn.settings.maxSteps.name",
    hint: "beaversMobilePawn.settings.maxSteps.hint",
    scope: "world",
    config: true,
    type: Number,
    default: 40,
    range: { min: 5, max: 200, step: 5 },
  });
  game.settings.register(MODULE_ID, S.STEP_DELAY, {
    name: "beaversMobilePawn.settings.stepDelay.name",
    hint: "beaversMobilePawn.settings.stepDelay.hint",
    scope: "world",
    config: true,
    type: Number,
    default: 180,
    range: { min: 0, max: 1000, step: 20 },
  });
  game.settings.register(MODULE_ID, S.MOVE_MODE, {
    name: "beaversMobilePawn.settings.moveMode.name",
    hint: "beaversMobilePawn.settings.moveMode.hint",
    scope: "world",
    config: true,
    type: String,
    default: "free",
    choices: {
      free: "beaversMobilePawn.settings.moveMode.free",
      strict: "beaversMobilePawn.settings.moveMode.strict",
    },
    onChange: () => Hooks.callAll(HOOK_MOVEMENT),
  });
  game.settings.register(MODULE_ID, S.MOVE_LIMIT, {
    name: "beaversMobilePawn.settings.moveLimit.name",
    hint: "beaversMobilePawn.settings.moveLimit.hint",
    scope: "world",
    config: true,
    type: Number,
    default: 6,
    range: { min: 1, max: 60, step: 1 },
    onChange: () => Hooks.callAll(HOOK_MOVEMENT),
  });
  // Per character: cells walked since the last reset, its limit and whether it is frozen or free. GMs write it.
  game.settings.register(MODULE_ID, S.MOVE_BUDGETS, {
    scope: "world",
    config: false,
    type: Object,
    default: {},
    onChange: () => Hooks.callAll(HOOK_MOVEMENT),
  });
}

export const getSetting = <T = any>(key: string): T => game.settings.get(MODULE_ID, key) as T;

/** Switch Foundry's "Disable Canvas" back off and forget that we had switched it on. */
export function releaseCanvas(): Promise<unknown> {
  try {
    return Promise.all([
      game.settings.set("core", "noCanvas", false),
      game.settings.set(MODULE_ID, S.CANVAS_FLIPPED, false),
    ]).catch((e) => console.warn(`${MODULE_ID} | could not re-enable the canvas`, e));
  } catch (e) {
    console.warn(`${MODULE_ID} | could not re-enable the canvas`, e);
    return Promise.resolve();
  }
}

export const getMoveMode = (): MoveMode => {
  const mode = getSetting<string>(S.MOVE_MODE);
  return (MOVE_MODES as readonly string[]).includes(mode) ? (mode as MoveMode) : "free";
};
export const getMoveLimit = (): number => getSetting<number>(S.MOVE_LIMIT);
export const getMoveBudgets = (): MoveBudgets => normalizeBudgets(getSetting(S.MOVE_BUDGETS), getMoveLimit());

export const getAssignments = (): Assignments => normalizeAssignments(getSetting(S.ASSIGNMENTS));

let exited: boolean | undefined;

/**
 * "Exit" on the phone only lasts for the one page load it reloads into: the mark is read once and removed, so the
 * next reload is back to what the GM assigned.
 */
export const hasExitedPhone = (): boolean => {
  if (exited === undefined) {
    try {
      exited = sessionStorage.getItem(EXIT_KEY) === "1";
      sessionStorage.removeItem(EXIT_KEY);
    } catch {
      exited = false;
    }
  }
  return exited;
};
export const setExitedPhone = () => {
  try {
    sessionStorage.setItem(EXIT_KEY, "1");
  } catch {
    /* private mode: exit then reloads straight back into the phone, the GM's assignment wins anyway */
  }
};

/**
 * Which part this browser plays. Only the GM decides: the role assigned to the user, else (Auto) a guess where
 * small touch screens of non-GM users are phones and everything else stays a normal Foundry client.
 *
 * A requested "phone" is then vetoed for GMs (the phone UI cannot run the game, and a GM stuck in it has
 * no way back to the settings) and for the one page load after the user pressed exit on the phone.
 */
export function resolveRole(): Role {
  const role = requestedRole();
  if (role !== "phone") return role;
  if (game.user.isGM) return "off";
  return hasExitedPhone() ? "off" : "phone";
}

function requestedRole(): Role {
  const assigned = getAssignments()[game.user.id]?.role;
  if (assigned === "phone" || assigned === "table" || assigned === "off") return assigned;
  if (game.user.isGM) return "off";
  const touchOnly = matchMedia("(pointer: coarse)").matches && matchMedia("(hover: none)").matches;
  return touchOnly && Math.min(screen.width, screen.height) <= 700 ? "phone" : "off";
}

/** Characters the user may pick on the phone: the GM's list, else everything the user owns. */
export function phoneActorIds(user: any = game.user): string[] {
  const assigned = getAssignments()[user.id]?.actors ?? [];
  const owned: string[] = user.isGM
    ? []
    : game.actors.filter((a: any) => a.testUserPermission(user, "OWNER")).map((a: any) => a.id);
  const fallback = [user.character?.id, ...owned].filter(Boolean) as string[];
  return chooseActorIds(assigned, fallback, (id) => !!game.actors.get(id));
}
