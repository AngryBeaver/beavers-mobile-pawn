import { changeHitDice, changeHp, changeTemp, slideSteps } from "../core/sliders.js";
import { gameSystem } from "../systems/index.js";
import type { Bar, BarKind } from "../systems/system.js";
import { MODULE_ID } from "../core/protocol.js";

/** A second tap within this time on the same bar, finger kept down, starts sliding. As on the Move page. */
const DOUBLE_TAP_MS = 350;
/** A tap may move this far (CSS pixels) and still count as a tap. */
const TAP_SLOP_PX = 12;

const t = (key: string, data?: Record<string, unknown>) =>
  data
    ? game.i18n.format(`beaversMobilePawn.phone.slide.${key}`, data)
    : game.i18n.localize(`beaversMobilePawn.phone.slide.${key}`);
const signed = (n: number) => (n > 0 ? `+${n}` : n < 0 ? `−${-n}` : "0");

interface Slide {
  kind: BarKind;
  def: Bar;
  bar: HTMLElement;
  pointerId: number;
  x0: number;
  steps: number;
  /** what the bar looked like before, to put it back */
  percentage: string;
  /** texts and fields the preview changed, with what they said before */
  saved: Map<HTMLElement, string>;
}

/**
 * Hit points, temporary hit points and hit dice on the mobile's (otherwise read-only) sheet: double-tap the bar,
 * keep the finger down on the second tap and slide sideways. Right adds, left subtracts, one point per step; a bubble
 * shows what it would be, the bar follows. Releasing saves it (the player owns the character, no table needed);
 * back to 0 or a cancelled touch changes nothing. Hit dice only count, nothing is rolled: dice stay at the table.
 */
export class SheetSliders {
  /** the bars of the game system (systems/): none, no sliders */
  private bars: Bar[];
  private lastTap?: { bar: HTMLElement; time: number; x: number; y: number };
  private down?: { bar: HTMLElement; x: number; y: number };
  private slide?: Slide;
  private bubble?: HTMLElement;
  private swallowClick = 0;

  constructor(
    private sheetPage: HTMLElement,
    private actor: () => any,
    private onStart: () => void,
  ) {
    this.bars = gameSystem().bars;
    if (!this.bars.length) return;
    sheetPage.addEventListener("pointerdown", (e) => this.onDown(e), true);
    sheetPage.addEventListener("pointermove", (e) => this.onMove(e), true);
    sheetPage.addEventListener("pointerup", (e) => this.onUp(e, false), true);
    sheetPage.addEventListener("pointercancel", (e) => this.onUp(e, true), true);
    // the click after a slide (a mouse, or a short slide) must not show the bar's info
    sheetPage.addEventListener(
      "click",
      (e) => {
        if (performance.now() > this.swallowClick) return;
        e.stopImmediatePropagation();
        e.preventDefault();
      },
      true,
    );
  }

  private barAt(target: EventTarget | null): { kind: BarKind; def: Bar; bar: HTMLElement } | undefined {
    const el = target instanceof Element ? target : undefined;
    for (const b of this.bars) {
      const bar = el?.closest<HTMLElement>(b.selector);
      if (bar && this.sheetPage.contains(bar)) return { kind: b.kind, def: b, bar };
    }
    return undefined;
  }

  private onDown(e: PointerEvent) {
    const found = this.barAt(e.target);
    if (!found || this.slide) return;
    const last = this.lastTap;
    this.lastTap = undefined;
    const double =
      !!last &&
      last.bar === found.bar &&
      performance.now() - last.time < DOUBLE_TAP_MS &&
      Math.hypot(e.clientX - last.x, e.clientY - last.y) < TAP_SLOP_PX * 2;
    if (!double) {
      this.down = { bar: found.bar, x: e.clientX, y: e.clientY };
      return;
    }
    this.down = undefined;
    this.sheetPage.setPointerCapture?.(e.pointerId);
    this.slide = {
      kind: found.kind,
      def: found.def,
      bar: found.bar,
      pointerId: e.pointerId,
      x0: e.clientX,
      steps: 0,
      percentage: found.bar.style.getPropertyValue("--bar-percentage"),
      saved: new Map(),
    };
    this.onStart();
    found.bar.classList.add("bmp-sliding");
    navigator.vibrate?.(15);
    this.show();
  }

  private onMove(e: PointerEvent) {
    const s = this.slide;
    if (!s || e.pointerId !== s.pointerId) return;
    e.preventDefault();
    const steps = slideSteps(e.clientX - s.x0);
    if (steps === s.steps) return;
    s.steps = steps;
    const shown = this.show();
    // a step that changes nothing any more (full, empty) gives no tick
    if (shown) navigator.vibrate?.(5);
  }

  private onUp(e: PointerEvent, cancelled: boolean) {
    const s = this.slide;
    if (!s) {
      // the first tap of a possible double tap: released close to where it went down
      const d = this.down;
      this.down = undefined;
      if (d && !cancelled && Math.hypot(e.clientX - d.x, e.clientY - d.y) < TAP_SLOP_PX)
        this.lastTap = { bar: d.bar, time: performance.now(), x: e.clientX, y: e.clientY };
      return;
    }
    if (e.pointerId !== s.pointerId) return;
    this.slide = undefined;
    this.swallowClick = performance.now() + 400;
    s.bar.classList.remove("bmp-sliding");
    this.hideBubble();
    if (cancelled || s.steps === 0) return this.restore(s);
    void this.apply(s).catch((err) => {
      console.error(`${MODULE_ID} | could not change ${s.kind}`, err);
      this.restore(s);
    });
  }

  private restore(s: Slide) {
    s.bar.style.setProperty("--bar-percentage", s.percentage);
    for (const [el, old] of s.saved) {
      if (el instanceof HTMLInputElement) el.value = old;
      else el.textContent = old;
    }
  }

  /** Show a number in the sheet's text or field while sliding; restore puts the old one back. */
  private preview(el: HTMLElement | null | undefined, text: string) {
    if (!el) return;
    const s = this.slide!;
    const input = el instanceof HTMLInputElement;
    if (!s.saved.has(el)) s.saved.set(el, input ? el.value : (el.textContent ?? ""));
    if (input) el.value = text;
    else el.textContent = text;
  }

  /** The bubble and the bar for the current step. Returns whether the step still changes something. */
  private show(): boolean {
    const s = this.slide!;
    const actor = this.actor();
    let text: string;
    let pct: number | undefined;
    let changes: boolean;
    if (s.kind === "hd") {
      const r = changeHitDice(gameSystem().hitDice(actor), s.steps);
      const dice = Object.entries(r.byFaces)
        .sort(([a], [b]) => Number(b) - Number(a))
        .map(([faces, n]) => `${signed(n)} d${faces}`)
        .join(" ");
      text = t("hd", { dice: dice || "0", value: r.value, max: r.max });
      this.preview(this.valueOf(s), String(r.value));
      pct = r.max ? (r.value / r.max) * 100 : 0;
      changes = Math.abs(r.done) === Math.abs(s.steps);
    } else {
      const hp = gameSystem().hp(actor);
      if (s.kind === "temp") {
        const temp = changeTemp(hp.temp, s.steps);
        this.preview(this.valueOf(s), temp ? String(temp) : "");
        text = t("temp", { delta: signed(temp - hp.temp), value: temp });
        changes = temp - hp.temp === s.steps;
      } else {
        const r = changeHp(hp, s.steps);
        const delta = r.value - hp.value - r.fromTemp;
        text = t("hp", { delta: signed(delta), value: r.value, max: hp.max });
        if (r.fromTemp) text += ` ${t("fromTemp", { n: signed(-r.fromTemp) })}`;
        this.preview(this.valueOf(s), String(r.value));
        const field = s.def.temp;
        const tmp = field ? s.bar.closest(field.group)?.querySelector<HTMLElement>(field.field) : undefined;
        if (hp.temp) this.preview(tmp, r.temp ? String(r.temp) : "");
        pct = hp.max ? Math.min(100, (r.value / hp.max) * 100) : 0;
        changes = Math.abs(delta) === Math.abs(s.steps);
      }
    }
    if (pct !== undefined) s.bar.style.setProperty("--bar-percentage", `${pct}%`);
    this.showBubble(s.bar, text);
    return changes;
  }

  /** the number in the bar that follows the slide */
  private valueOf(s: Slide): HTMLElement | null {
    return s.def.value ? s.bar.querySelector<HTMLElement>(s.def.value) : null;
  }

  private async apply(s: Slide) {
    const actor = this.actor();
    if (!actor) return;
    const system = gameSystem();
    if (s.kind === "hd") return system.setHitDiceSpent(actor, changeHitDice(system.hitDice(actor), s.steps).spent);
    const hp = system.hp(actor);
    if (s.kind === "temp") return system.setTemp(actor, changeTemp(hp.temp, s.steps));
    const r = changeHp(hp, s.steps);
    return system.setHp(actor, r.value, r.temp);
  }

  private showBubble(bar: HTMLElement, text: string) {
    if (!this.bubble) {
      this.bubble = document.createElement("div");
      this.bubble.className = "bmp-slide-bubble";
      document.getElementById("bmp-root")?.appendChild(this.bubble);
    }
    this.bubble.textContent = text;
    const r = bar.getBoundingClientRect();
    const w = this.bubble.offsetWidth;
    const left = Math.min(Math.max(8, r.left + r.width / 2 - w / 2), window.innerWidth - w - 8);
    this.bubble.style.left = `${left}px`;
    this.bubble.style.top = `${Math.max(8, r.top - this.bubble.offsetHeight - 10)}px`;
  }

  private hideBubble() {
    this.bubble?.remove();
    this.bubble = undefined;
  }
}
