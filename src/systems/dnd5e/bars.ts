/** dnd5e: the hit points, temporary hit points and hit dice bars of the character sheet, read and saved. */
import type { Hp, HitDiceClass } from "../../core/sliders.js";
import type { Bar } from "../system.js";

export const bars: Bar[] = [
  { kind: "temp", selector: ".meter.hit-points .tmp", value: "input" },
  {
    kind: "hp",
    selector: ".progress.hit-points",
    value: ".label .value",
    temp: { group: ".meter", field: ".tmp input" },
  },
  { kind: "hd", selector: ".meter.hit-dice", value: ".label .value" },
];

export function hp(actor: any): Hp {
  const hp = actor?.system?.attributes?.hp ?? {};
  return {
    value: Number(hp.value) || 0,
    // the maximum it may be healed to: effectiveMax (with the maximum's own changes)
    max: Number(hp.effectiveMax ?? hp.max) || 0,
    temp: Number(hp.temp) || 0,
  };
}

/** the hit dice of each class: the class item's hd (denomination "d10", max, spent) */
export function hitDice(actor: any): HitDiceClass[] {
  const hd = actor?.system?.attributes?.hd;
  return [...(hd?.classes ?? [])].map((cls: any) => ({
    id: cls.id,
    faces: parseInt(String(cls.system?.hd?.denomination ?? "d0").slice(1)) || 0,
    max: Number(cls.system?.hd?.max) || 0,
    spent: Number(cls.system?.hd?.spent) || 0,
  }));
}

export const setHp = (actor: any, value: number, temp: number) =>
  actor.update({ "system.attributes.hp.value": value, "system.attributes.hp.temp": temp });

export const setTemp = (actor: any, temp: number) => actor.update({ "system.attributes.hp.temp": temp });

export async function setHitDiceSpent(actor: any, spent: Record<string, number>) {
  const updates = Object.entries(spent).map(([_id, n]) => ({ _id, "system.hd.spent": n }));
  if (updates.length) await actor.updateEmbeddedDocuments("Item", updates);
}
