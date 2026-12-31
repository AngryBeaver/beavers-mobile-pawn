/** dnd5e (D&D 5th edition): everything of Pawn that only works there. */
import type { GameSystem } from "../system.js";
import { bars, hitDice, hp, setHitDiceSpent, setHp, setTemp } from "./bars.js";
import { itemCardTooltip } from "./card.js";
import { containerIdOf } from "./containers.js";

export const dnd5e: GameSystem = {
  id: "dnd5e",
  bars,
  hp,
  hitDice,
  setHp,
  setTemp,
  setHitDiceSpent,
  itemCardTooltip,
  containerIdOf,
};
