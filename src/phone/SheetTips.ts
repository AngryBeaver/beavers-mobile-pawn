/**
 * The info of an element on the mobile's sheet (its Foundry tooltip, e.g. an item's card) opens with a tap and stays
 * open, docked as a card above the tab bar (css: body.bmp-tip-open #tooltip). Only one at a time: tapping another
 * element shows that one. It closes on a tap on the same element, on the card, anywhere else on the sheet, on a tab of
 * the sheet, on the other page and when the character changes. The tap never does what a click would (the sheet stays
 * read-only, see PhoneApp).
 *
 * The content comes from Foundry's TooltipManager (game.tooltip.activate), so a system fills it as on a computer: dnd5e
 * loads its item card into it. Foundry's own hover handling (pointerenter / pointerleave, a touch fires them too) is
 * kept away from the sheet: lifting the finger would close the card again.
 *
 * Items: a tap anywhere on an item's row shows the item's card. A row without one gets a card built from the item, as
 * Beaver's Action HUD does: picture, name, description. With Beaver's Imbued Gear the card also lists the item's
 * sockets, as Imbued Gear draws them in the row (its rings and what each one says).
 */

const TOOLTIPPED = "[data-tooltip], [data-tooltip-html], [data-tooltip-text]";
/** an item's row on an actor sheet (dnd5e and most systems) */
const ITEM_ROW = "[data-item-id]";
/** the tooltip of an item row that is the item's card (dnd5e: loaded from the item's uuid) */
const ITEM_CARD = '[data-tooltip-html*="data-uuid"]';
const IMBUED_GEAR = "beavers-imbued-gear";
const OPEN = "bmp-tip-open";
/** on the card while it slides out (css), then it is gone */
const CLOSING = "bmp-tip-out";
const CLOSE_MS = 160;
/** the sheet scrolled by the Pawn itself (keepVisible) does not close the card */
const OWN_SCROLL_MS = 700;
const SOURCE = "bmp-tip-source";

const esc = (s: unknown) =>
  String(s ?? "").replace(
    /[&<>"']/g,
    (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]!,
  );

/**
 * An item's card (dnd5e's, or one built from the item in the same structure) laid out for the phone: a head row with
 * name and kind on the left and money and weight on the right; below it the picture with the description next to it,
 * flowing under it when long; the badges under the picture (css). The name and the money and weight move into the head
 * row, the rest is css.
 */
function shape(tooltip: HTMLElement) {
  const content = tooltip.querySelector<HTMLElement>("section.content");
  const name = content?.querySelector<HTMLElement>(":scope > .header .top .name");
  if (!content || !name || content.classList.contains("bmp-shaped")) return;
  content.classList.add("bmp-shaped");
  // one head row: name and kind on the left, money, charges and weight on the right
  const head = document.createElement("div");
  head.className = "bmp-tip-head";
  head.append(name);
  const facts = content.querySelector<HTMLElement>(":scope > .header .bottom");
  if (facts) head.append(facts);
  content.prepend(head);
}

/**
 * What a socket of Beaver's Imbued Gear holds, short: "Might Essence IV (Attack rolls with this weapon +2)", or
 * "Empty". Its tier and worth show on the ring itself. From the ring's tooltip; anything else stays as it is.
 */
function socketText(ring: HTMLElement): string {
  const tip = ring.dataset.tooltip ?? "";
  if (ring.classList.contains("empty")) return game.i18n.localize("beaversMobilePawn.phone.socketEmpty");
  const m = tip.match(/^(.+?) \([^()]*\)(, [^:]+)?: ([\s\S]*)$/);
  return m ? `${m[1]} (${m[3].trim().replace(/\.$/, "")})${m[2] ?? ""}` : tip;
}

export class SheetTips {
  /** the tapped element (highlighted) */
  private source?: HTMLElement;
  /** the sockets section of the shown item, kept in the card when a system fills it later */
  private extra?: string;
  private observer?: MutationObserver;
  private closing?: number;
  /** a close is under way (finishClosing still to come) */
  private closingSince = false;
  private ownScrollUntil = 0;

  /** tabBar: the card docks above it. actor: the sheet's actor, for its items */
  constructor(
    private sheetPage: HTMLElement,
    private tabBar: HTMLElement,
    private actor: () => any,
  ) {
    // Window capture runs before Foundry's listeners (capture on document.body). The shown card too, and what holds it:
    // a touch first "enters" the page (body, html), and a finger that scrolls in the card "leaves" it when the browser
    // takes the touch for scrolling; Foundry would take either as the pointer gone and hide the card.
    for (const type of ["pointerenter", "pointerleave", "pointerover", "pointerout"]) {
      window.addEventListener(
        type,
        (e) => {
          const target = e.target as Node;
          const tip = game.tooltip?.tooltip;
          const onCard = !!this.source && !!tip && (tip.contains(target) || target.contains?.(tip));
          if (this.sheetPage.contains(target) || onCard) e.stopPropagation();
        },
        true,
      );
    }
    // a tap on the card closes it (it scrolls inside, a scroll is no tap)
    game.tooltip?.tooltip?.addEventListener("click", () => {
      if (this.source) this.close();
    });
    // scrolling the sheet closes it (scroll does not bubble: capture catches the sheet's scrolling boxes)
    this.sheetPage.addEventListener(
      "scroll",
      () => {
        if (this.source && performance.now() > this.ownScrollUntil) this.close();
      },
      true,
    );
  }

  /** A tap on the sheet (not on its tabs): open, switch or close the info. */
  tap(target: Element | null) {
    const inSheet = (el: Element | null | undefined) =>
      el && this.sheetPage.contains(el) ? (el as HTMLElement) : undefined;
    const tipped = inSheet(target?.closest?.(TOOLTIPPED));
    const row = inSheet(target?.closest?.(ITEM_ROW));
    // a small part of a row with its own tooltip (Equipped, a socket ring) shows that; the rest of the row the item
    // (an empty tooltip only names it, e.g. dnd5e's container tile: that is the item, not a part)
    const said = (el: HTMLElement) => !!(el.dataset.tooltipHtml || el.dataset.tooltipText || el.dataset.tooltip);
    const part =
      tipped && (!row || (row.contains(tipped) && tipped !== row && !tipped.matches(ITEM_CARD) && said(tipped)));
    const source = part ? tipped : (row ?? tipped);
    // the same again closes it; unless its card is no longer shown (gone some other way): then it opens again
    if (!source || (source === this.source && this.shown())) return this.close();
    if (source === row) return void this.openItem(row);
    this.open(source, source);
  }

  /** the card is on the screen */
  private shown(): boolean {
    return !!game.tooltip?.tooltip?.classList.contains("active") && document.body.classList.contains(OPEN);
  }

  /** an item's row: its card (the system's tooltip, else built from the item), with its sockets */
  private async openItem(row: HTMLElement) {
    const item = this.actor()?.items?.get(row.dataset.itemId);
    const card = row.querySelector<HTMLElement>(ITEM_CARD) ?? (row.matches(TOOLTIPPED) ? row : null);
    const extra = this.socketsOf(row, item);
    if (card) return this.open(row, card, undefined, extra);
    if (!item) return this.close();
    this.open(row, row, await this.itemCard(item), extra);
  }

  /** source: highlighted; element: whose tooltip shows; html: the card when the element has none; extra: added to it */
  private open(source: HTMLElement, element: HTMLElement, html?: string, extra?: string) {
    const manager = game.tooltip;
    if (!manager) return;
    this.finishClosing();
    this.extra = extra;
    this.source?.classList.remove(SOURCE);
    this.source = source;
    source.classList.add(SOURCE);
    const above = window.innerHeight - this.tabBar.getBoundingClientRect().top + 8;
    document.body.style.setProperty("--bmp-tip-bottom", `${Math.max(8, Math.round(above))}px`);
    document.body.classList.add(OPEN);
    manager.activate(element, html ? { html } : {});
    this.keepExtra();
    navigator.vibrate?.(8);
    this.keepVisible(source, above);
  }

  /**
   * Slides the card out (css), then it is gone: when its animation ends, a timer as the fallback. A closing card takes
   * no touches (css), so it never covers anything. immediately: no animation (the page changes).
   */
  close(immediately = false) {
    this.observer?.disconnect();
    this.observer = undefined;
    this.extra = undefined;
    if (!this.source) return void (immediately && this.finishClosing());
    this.source.classList.remove(SOURCE);
    this.source = undefined;
    const tooltip: HTMLElement | undefined = game.tooltip?.tooltip;
    this.closingSince = true;
    if (immediately || !tooltip) return this.finishClosing();
    tooltip.classList.add(CLOSING);
    // the card's own animation (animations inside it bubble up too)
    const onEnd = (e: AnimationEvent) => {
      if (e.target !== tooltip) return;
      tooltip.removeEventListener("animationend", onEnd);
      this.finishClosing();
    };
    tooltip.addEventListener("animationend", onEnd);
    clearTimeout(this.closing);
    this.closing = window.setTimeout(() => this.finishClosing(), CLOSE_MS + 150);
  }

  private finishClosing() {
    if (!this.closingSince) return;
    this.closingSince = false;
    clearTimeout(this.closing);
    this.closing = undefined;
    const tooltip: HTMLElement | undefined = game.tooltip?.tooltip;
    tooltip?.classList.remove(CLOSING);
    if (this.source) return; // opened again meanwhile
    document.body.classList.remove(OPEN);
    if (tooltip?.classList.contains("active")) game.tooltip.deactivate();
  }

  /**
   * An item's card laid out for the phone (shape), with its sockets: a system may fill the card later (dnd5e loads the
   * item's card into it and replaces what is there), so this runs again whenever the card's content changes.
   */
  private keepExtra() {
    this.observer?.disconnect();
    this.observer = undefined;
    const tooltip: HTMLElement | undefined = game.tooltip?.tooltip;
    if (!tooltip) return;
    const add = () => {
      // still loading (dnd5e's spinner): wait for the content
      if (tooltip.querySelector(".loading")) return;
      shape(tooltip);
      if (!this.extra || tooltip.querySelector(".bmp-tip-extra")) return;
      const content = tooltip.querySelector("section.content") ?? tooltip;
      content.insertAdjacentHTML("beforeend", this.extra);
    };
    add();
    this.observer = new MutationObserver(add);
    this.observer.observe(tooltip, { childList: true });
  }

  /** Beaver's Imbued Gear: the sockets of the item as it draws them in the row, each with what it says */
  private socketsOf(row: HTMLElement, item: any): string | undefined {
    const api = game.modules.get(IMBUED_GEAR)?.active ? game.modules.get(IMBUED_GEAR)?.api : undefined;
    if (!api?.socketsOf?.(item)?.length) return undefined;
    const rings = Array.from(row.querySelectorAll<HTMLElement>(`.${IMBUED_GEAR}-socket`));
    if (!rings.length) return undefined;
    const lines = rings
      .map((ring) => {
        const copy = ring.cloneNode(true) as HTMLElement;
        copy.removeAttribute("data-tooltip");
        copy.classList.remove(SOURCE);
        return `<li>${copy.outerHTML}<span>${esc(socketText(ring))}</span></li>`;
      })
      .join("");
    const title = game.i18n.localize("beaversMobilePawn.phone.sockets");
    return `<section class="bmp-tip-extra bmp-tip-sockets"><h4>${esc(title)}</h4><ul>${lines}</ul></section>`;
  }

  /** a card from the item itself (Beaver's Action HUD does the same): picture, name, its description enriched */
  private async itemCard(item: any): Promise<string> {
    const raw = item.system?.description?.value ?? item.system?.description ?? "";
    let description = "";
    try {
      const TextEditor = foundry.applications?.ux?.TextEditor?.implementation ?? (globalThis as any).TextEditor;
      description = await TextEditor.enrichHTML(String(raw ?? ""), { relativeTo: item, secrets: item.isOwner });
    } catch (e) {
      console.warn("beavers-mobile-pawn | could not enrich the description of", item.name, e);
      description = esc(raw);
    }
    // the structure of dnd5e's item card, so both are laid out alike (shape, css)
    return `<section class="content bmp-tip-item"><section class="header"><div class="top">
      <img src="${esc(item.img)}" alt=""><div class="name"><span class="title">${esc(item.name)}</span></div></div></section>
      <section class="description">${description}</section></section>`;
  }

  /** The tapped element must not end up under its own card: scroll the sheet until it is above the card's room. */
  private keepVisible(element: HTMLElement, cardBottom: number) {
    const cardTop = window.innerHeight - cardBottom - window.innerHeight * 0.45; // the card's largest size (css)
    const overlap = element.getBoundingClientRect().bottom - (cardTop - 8);
    if (overlap <= 0) return;
    for (let box = element.parentElement; box && box !== document.body; box = box.parentElement) {
      const overflow = getComputedStyle(box).overflowY;
      if ((overflow === "auto" || overflow === "scroll") && box.scrollHeight > box.clientHeight) {
        this.ownScrollUntil = performance.now() + OWN_SCROLL_MS;
        box.scrollBy({ top: overlap, behavior: "smooth" });
        return;
      }
    }
  }
}
