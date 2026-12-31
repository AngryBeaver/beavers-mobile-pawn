/**
 * What Mobile Pawn needs from a game system, in one place: each system has a directory beside this file (dnd5e/), the
 * rest of Pawn only asks gameSystem() (index.ts). A system without one gets generic.ts: the sheet, moving, doors,
 * actions on bodies and the party's stash work everywhere; the sliders and the item cards in Pawn's own rows do not.
 */
import type { Hp, HitDiceClass } from "../core/sliders.js";
import type { ItemLike } from "../core/containers.js";

export type BarKind = "hp" | "temp" | "hd";

/** A bar on the system's sheet that a double tap and a slide change. */
export interface Bar {
  kind: BarKind;
  /** the bar (the first bar that holds the touch wins: temp before hp when it sits inside it) */
  selector: string;
  /** in the bar: the number (text or field) that follows the slide */
  value?: string;
  /** hp only: the temporary hit points' field next to it (from the bar's closest(group)) */
  temp?: { group: string; field: string };
}

export interface GameSystem {
  id: string;
  /** the bars of the sheet that a slide changes; none: no sliders */
  bars: Bar[];
  hp(actor: any): Hp;
  hitDice(actor: any): HitDiceClass[];
  /** saves hit points and temporary hit points */
  setHp(actor: any, value: number, temp: number): Promise<unknown>;
  setTemp(actor: any, temp: number): Promise<unknown>;
  /** saves the spent hit dice per class (item id) */
  setHitDiceSpent(actor: any, spent: Record<string, number>): Promise<unknown>;
  /** the tooltip of an item's row that is the item's full card, or undefined (Pawn builds one) */
  itemCardTooltip(item: any): string | undefined;
  /** the id of the container an item names as the one it is in (the system keeps it on the item), or undefined */
  containerIdOf(item: ItemLike): string | undefined;
}
