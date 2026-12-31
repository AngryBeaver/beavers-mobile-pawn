/** The game system Pawn runs in: its own directory, else the generic one. */
import { dnd5e } from "./dnd5e/index.js";
import { generic } from "./generic.js";
import type { GameSystem } from "./system.js";

const SYSTEMS: Record<string, GameSystem> = { dnd5e };

let current: GameSystem | undefined;

export function gameSystem(): GameSystem {
  const id = String(game.system?.id ?? "");
  if (current?.id !== id) current = SYSTEMS[id] ?? generic(id);
  return current;
}
