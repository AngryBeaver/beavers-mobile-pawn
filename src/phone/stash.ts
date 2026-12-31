/**
 * The party's stash on the mobile (Beaver's Party Stash 1.1.0 or newer), read-only, in the bottom panel: a tap on the
 * "Party Stash" item every member carries opens it, as on the desktop. Its coins, its items (a container in it opens
 * in the panel's next level, see PhoneApp.openLevel) and the last moves of its log. A tap on an item shows its card,
 * as on the sheet (SheetTips).
 * Only when Party Stash is active, there is a stash and this user may see it (Party Stash gives its members owner
 * rights).
 */
import { contentsOf, isContainer, topLevel } from "../core/containers.js";
import { gameSystem } from "../systems/index.js";

export const PARTY_STASH = "beavers-party-stash";
const LOG_LINES = 5;

const esc = (s: unknown) =>
  String(s ?? "").replace(
    /[&<>"']/g,
    (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]!,
  );
const t = (key: string, data?: Record<string, unknown>) =>
  data
    ? game.i18n.format(`beaversMobilePawn.phone.${key}`, data)
    : game.i18n.localize(`beaversMobilePawn.phone.${key}`);

/** Party Stash's api, when it is active */
function api(): any {
  const module = game.modules.get(PARTY_STASH);
  return module?.active ? (module as any).api : undefined;
}

/**
 * Party Stash 1.2.0 or newer: its own sheet fits the panel (narrow layout) and draws its rows as sheets do, so other
 * modules mark them (Imbued Gear's sockets, Crafting's crafted icon). Older: Pawn draws the stash itself (stashHtml).
 */
export function ownStashSheet(): boolean {
  const module = game.modules.get(PARTY_STASH) as any;
  return !!module?.active && !foundry.utils.isNewerVersion("1.2.0", String(module.version ?? "0"));
}

/** the stash, when this user may see it */
export function visibleStash(): any {
  const stash = api()?.stash?.();
  if (!stash) return undefined;
  return game.user.isGM || stash.testUserPermission?.(game.user, "OBSERVER") ? stash : undefined;
}

/** a flag of Party Stash's (read directly: getFlag throws while Party Stash is not active) */
const flagOf = (doc: any, key: string): unknown => doc?.flags?.[PARTY_STASH]?.[key];

/** the "Party Stash" item a member carries: on the desktop a click opens the stash */
export function isCarrier(item: any): boolean {
  return !!flagOf(item, "carrier");
}

/** an item of the stash's own: its coin items and the carriers are no items here */
function isStashThing(item: any): boolean {
  return !!(flagOf(item, "currency") || isCarrier(item));
}

const qtyOf = (item: any): number => Number(item.system?.quantity) || 1;

/**
 * An item's row (the stash and the container panel): its picture, name and quantity; a container shows how many it
 * holds and a chevron. The row's tooltip is the item's card where the system has one (systems/), as on the sheet
 * (SheetTips shows it).
 */
export function itemRow(item: any, items: any[]): string {
  const container = isContainer(item);
  const count = container ? contentsOf(item, items, gameSystem().containerIdOf).length : 0;
  const tooltip = container ? undefined : gameSystem().itemCardTooltip(item);
  const card = tooltip ? ` data-tooltip-html="${esc(tooltip)}"` : "";
  const qty = qtyOf(item);
  return `<div class="bmp-irow ${container ? "bmp-container" : ""}" data-item-id="${esc(item.id)}"${card}>
    <img src="${esc(item.img)}" alt="">
    <span class="bmp-irow-name">${esc(item.name)}</span>
    ${container ? `<span class="bmp-irow-count">${count}</span><i class="fa-solid fa-chevron-right"></i>` : qty > 1 ? `<span class="bmp-irow-qty">×${qty}</span>` : ""}
  </div>`;
}

/** items by name, containers first */
export function sorted(items: any[]): any[] {
  return [...items].sort(
    (a, b) => Number(isContainer(b)) - Number(isContainer(a)) || String(a.name).localeCompare(String(b.name)),
  );
}

/** the items of the stash that are things (no coin items, no carriers) */
export function stashItems(stash: any): any[] {
  return stash.items.contents.filter((i: any) => !isStashThing(i));
}

/** The stash's level of the panel: its header, coins, items and last moves. */
export function stashHtml(stash: any): string {
  const data = api()?.data?.() ?? { coins: {}, log: [] };
  const all = stashItems(stash);
  const items = sorted(topLevel(all, gameSystem().containerIdOf));
  const currencies: any[] = (globalThis as any).beaversSystemInterface?.configCurrencies ?? [];
  // the largest coin first
  const coins = [...currencies]
    .sort((a, b) => (Number(b.factor) || 0) - (Number(a.factor) || 0))
    .filter((c) => (data.coins?.[c.id] ?? 0) > 0)
    .map(
      (c) =>
        `<span class="bmp-coin">${c.component?.img ? `<img src="${esc(c.component.img)}" alt="">` : ""}<b>${esc(data.coins[c.id])}</b> ${esc(c.label)}</span>`,
    )
    .join("");
  const verb = (op: string) =>
    game.i18n.localize(`beaversPartyStash.${op === "in" ? "putIn" : op === "add" ? "added" : "tookOut"}`);
  const log = [...(data.log ?? [])]
    .reverse()
    .slice(0, LOG_LINES)
    .map(
      (e: any) =>
        `<li><img src="${esc(e.img)}" alt=""><span><b>${esc(e.actorName)}</b> ${esc(verb(e.op))} ${e.coins ? "" : `${esc(e.qty)}× `}${esc(e.name)}${e.recipe ? ` <em>· ${esc(e.recipe)}</em>` : ""}</span></li>`,
    )
    .join("");
  return `
    <header class="bmp-stash-head">
      <img src="${esc(stash.img)}" alt="">
      <div><h2>${esc(stash.name)}</h2><span>${esc(t("stashItems", { count: items.length }))}</span></div>
    </header>
    <section class="bmp-stash-sec">
      <h3>${esc(t("stashCoins"))}</h3>
      <div class="bmp-coins">${coins || `<span class="bmp-none">${esc(t("stashNoCoins"))}</span>`}</div>
    </section>
    <section class="bmp-stash-sec">
      <h3>${esc(t("stashItemsTitle"))}</h3>
      <div class="bmp-rows">${items.map((i) => itemRow(i, all)).join("") || `<span class="bmp-none">${esc(t("stashEmpty"))}</span>`}</div>
    </section>
    <section class="bmp-stash-sec">
      <h3>${esc(t("stashLog"))}</h3>
      <ol class="bmp-stash-log">${log || `<li class="bmp-none">${esc(t("stashNoLog"))}</li>`}</ol>
    </section>`;
}

/**
 * changed(): an item of an actor came, changed or went, or an actor changed (the stash's log, coins, members,
 * ownership), when concerns(actor) says it matters. Once things are quiet.
 */
export function watchActors(concerns: (actor: any) => boolean, changed: () => void) {
  let timer: number | undefined;
  const soon = () => {
    clearTimeout(timer);
    timer = window.setTimeout(changed, 150);
  };
  for (const hook of ["createItem", "updateItem", "deleteItem"]) {
    Hooks.on(hook, (item: any) => {
      if (item?.parent && concerns(item.parent)) soon();
    });
  }
  for (const hook of ["createActor", "updateActor", "deleteActor"]) {
    Hooks.on(hook, (actor: any) => {
      if (flagOf(actor, "stash") || concerns(actor)) soon();
    });
  }
}
