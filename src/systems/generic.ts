/** Any game system without its own directory: no sliders, cards built by Pawn, containers that hold their items. */
import type { GameSystem } from "./system.js";

export const generic = (id: string): GameSystem => ({
  id,
  bars: [],
  hp: () => ({ value: 0, max: 0, temp: 0 }),
  hitDice: () => [],
  setHp: async () => undefined,
  setTemp: async () => undefined,
  setHitDiceSpent: async () => undefined,
  itemCardTooltip: () => undefined,
  containerIdOf: () => undefined,
});
