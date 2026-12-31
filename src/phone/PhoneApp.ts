import {
  actionsToPad,
  nextPick,
  sanitizeActions,
  type ActionDir,
  type ActionTarget,
  type TokenAction,
} from "../core/actions.js";
import { pickActor } from "../core/assignments.js";
import {
  aroundToPad,
  sanitizeAround,
  type AroundDir,
  type DoorExtension,
  type Point,
  type Segment,
} from "../core/doors.js";
import { describeDoor, doorExtension } from "../extensions/doorExtensions.js";
import { fanHit, fanLayout, type FanLayout } from "../core/fan.js";
import { extendPathToward, ORIGIN, sanitizePath, stepCount, toWaypoints, type Cell, type Path } from "../core/path.js";
import {
  MODULE_ID,
  SOCKET_NAME,
  type ActionsMessage,
  type DoorMessage,
  type DoorResultMessage,
  type LocatedMessage,
  type PathMessage,
  type PathResultMessage,
  type PawnMessage,
} from "../core/protocol.js";
import { angleToTable, toTable, type Seat } from "../core/seat.js";
import { getAssignments, getSetting, phoneActorIds, releaseCanvas, S, setExitedPhone } from "../settings.js";
import { SheetSliders } from "./SheetSliders.js";
import { SheetTips } from "./SheetTips.js";
import { isCarrier, itemRow, ownStashSheet, sorted, stashHtml, visibleStash, watchActors } from "./stash.js";
import { contentsOf, isContainer } from "../core/containers.js";
import { gameSystem } from "../systems/index.js";
import { keepScreenOn } from "./wakeLock.js";

const SEND_INTERVAL_MS = 60;
const RESULT_TIMEOUT_MS = 4000;
/** An action on a body that takes longer than this says it is still waiting (often for the Gamemaster's Foundry). */
const STILL_WAITING_MS = 10000;
/** Longest gap between the first tap's release and the second touch that still counts as a double tap. */
const DOUBLE_TAP_MS = 350;
/** How far (in cells) the finger must leave the touched cell's centre before a press turns the token. */
const TURN_DEAD_ZONE = 0.5;
/** The pad always shows at least this many rows; on a short screen the cells shrink to fit them. */
const MIN_ROWS = 11;
/** After using a door: how long the result stays, then how long everything takes to fade. */
const DOOR_HOLD_MS = 700;
const DOOR_FADE_MS = 400;
const DENY_SHAKE_MS = 450;
/** How far (in cells) the finger must move on an armed door before the press drags the door instead of tapping it. */
const DOOR_DRAG_DEAD_ZONE = 0.2;

/** One thing in a fan: the door in that direction, or a token with actions. */
type FanItem = { door: true } | { door: false; target: ActionTarget };

/**
 * armed: a turn was released over a door, the door waits for a tap. door: the tap was sent, waiting for the table.
 * doorFx: the table answered, the result shows and fades. doorDrag: pressed on the armed door; a release without
 * moving taps it, sliding moves a door that a door extension handles (see DoorMotion) by any amount.
 */
type State = "idle" | "turning" | "dragging" | "pending" | "moving" | "armed" | "door" | "doorFx" | "doorDrag";

const t = (key: string, data?: Record<string, unknown>) =>
  data
    ? game.i18n.format(`beaversMobilePawn.phone.${key}`, data)
    : game.i18n.localize(`beaversMobilePawn.phone.${key}`);
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

/**
 * v14 builds a region's polygon tree lazily through `polygonTree`, but parts of the movement code (level changes
 * and teleports after a region's "move in") read the cached field directly. On a client with a canvas, drawing the
 * region fills it; the phone has none, so the level change crashed. Reading the getter once fills the cache. Shape or
 * grid changes clear it again, so this runs before every move.
 */
function warmRegions(scene: any) {
  for (const region of scene?.regions ?? []) {
    try {
      void region.polygonTree;
    } catch (e) {
      console.warn(`${MODULE_ID} | could not prepare region ${region.id}`, e);
    }
  }
}
const esc = (s: unknown) =>
  String(s ?? "").replace(
    /[&<>"']/g,
    (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]!,
  );

/** a level of the panel: the party's stash or a container (an item) */
const STASH = "stash";
type Level = typeof STASH | any;
/** the actor whose items a level shows */
const actorOf = (level: Level): any => (level === STASH ? visibleStash() : level?.parent);
const CHEVRON = ' <i class="fa-solid fa-chevron-right"></i> ';

/**
 * Runs on the phone. A header (exit, character picker) above two swipeable pages: the character sheet
 * (not interactable) and a grid pad. Both pages always belong to the character chosen in the header.
 * The pad knows no map: the first touch is the actor's cell, the drag is a path of relative cells.
 * The table screen answers with the wall-clipped path.
 *
 * Gestures on the pad: double-tap the actor's cell and keep the finger down on the second tap to draw.
 * After release, a tap on the destination walks the token there, a double tap anywhere else cancels.
 * A single press that slides away from its cell turns the token toward the finger, live, without any path.
 *
 * The pad is drawn as the player sees it. A player sitting at another edge of the table screen (the GM sets the
 * seat) means something else by "up": paths and angles are turned into the table's orientation only when they
 * leave the phone (messages, token move, rotation), never for drawing.
 */
export class PhoneApp {
  private actors: any[] = [];
  private actor: any;
  private root!: HTMLElement;
  private pages!: HTMLElement;
  private sheetPage!: HTMLElement;
  private actorBtn!: HTMLButtonElement;
  private drawer!: HTMLElement;
  private canvasEl!: HTMLCanvasElement;
  private ctx!: CanvasRenderingContext2D;
  private status!: HTMLElement;
  private tips!: SheetTips;
  /** the item cards of the panel (the stash, a container) */
  private panelTips!: SheetTips;
  /** the level shown in the panel (the stash or a container), and the levels it is in (back) */
  private shown?: { level: Level; trail: Level[] };
  /** Party Stash's own sheet while it is in the panel (Party Stash 1.2.0 or newer) */
  private stashSheet?: any;

  private minCols = 9; // the "grid columns" setting: never fewer across
  private cols = 9;
  private cellPx = 40;
  private rows = 12;

  private state: State = "idle";
  private start: Cell = [0, 0]; // pad cell of the first touch
  private path: Path = [ORIGIN]; // as the player sees it, see tablePath()
  private seat: Seat = "bottom"; // fixed per gesture, so a GM change mid-drag can't bend the path
  private seq = 0;
  private finalSeq = -1;
  private result?: PathResultMessage;
  private lastSend = 0;
  private sendTimer?: number;
  private resultTimer?: number;
  private downCell?: Cell; // pad cell of a touch that may still become a tap
  private lastTap?: { cell: Cell; time: number };
  private tapTimer?: number;
  private token?: any; // the actor's token on the table's scene, as far as the phone knows
  private turnAngle?: number; // screen direction from the touched cell to the finger, radians
  private turnSent?: number;
  private turnTimer?: number;
  private around: AroundDir[] = []; // walls and doors next to the token, pad orientation, from the last "located"
  private hoverDir?: Cell; // the neighbour cell the finger is on while turning, relative to start
  private doorSeq = 0;
  private doorTimer?: number;
  private fx?: { deny: boolean; text?: string; since: number };
  private fxFrame?: number;
  private icons = new Map<string, HTMLImageElement>();
  private doorGrab?: { pointer: Point; amount: number; moved: boolean }; // where a press on the armed door started
  private dragAmount?: number; // how far the dragged door would open, while doorDrag has moved
  private locateSeq = 0;
  private actions: ActionDir[] = []; // tokens next to the character with actions, pad orientation, see onActions
  private running = false; // an action on a token was started, waiting for crafting
  private fan?: { dir: Cell; items: FanItem[]; layout: FanLayout }; // several things on one neighbour cell
  private fanHover?: number; // the fan ring under the finger

  start_() {
    this.minCols = getSetting<number>(S.PAD_COLUMNS);
    document.body.classList.add("bmp-phone");
    keepScreenOn();
    this.buildDom();
    game.socket.on(SOCKET_NAME, (msg: PawnMessage) => {
      if (msg.type === "result" && msg.to === game.user.id) this.onResult(msg);
      else if (msg.type === "located" && msg.to === game.user.id) this.onLocated(msg);
      else if (msg.type === "doorResult" && msg.to === game.user.id) this.onDoorResult(msg);
      else if (msg.type === "actions" && msg.to === game.user.id) this.onActions(msg);
    });
    // The phone has the scene's data without a canvas: keep a shown door in step when someone else uses it.
    Hooks.on("updateWall", (wall: any) => {
      const shown = this.around.find((a) => a.door.id === wall.id);
      if (!shown) return;
      this.refreshDoor(shown, wall);
      this.draw();
    });
    // The sheet renders itself into a Foundry window, move it into our page as soon as it exists.
    const onRender = (app: any) => {
      // the stash's sheet in the panel drew itself again: its rows are new, a card shown was of an old one
      if (app && app === this.stashSheet) {
        this.panelTips?.close(true);
        return this.adoptStashSheet();
      }
      if (!this.actor || app !== this.actor.sheet) return;
      // the sheet drew itself again (something changed): an open info would show what was, and its row is gone
      this.tips.close();
      this.adoptSheet();
    };
    Hooks.on("renderActorSheet", onRender);
    Hooks.on("renderApplicationV2", onRender);
    window.addEventListener("resize", () => this.resize());
    this.resize();
    this.refreshActors(true);
  }

  /** (Re)read which characters this user may use, e.g. after the GM changed the assignments. */
  refreshActors(initial = false) {
    const ids = phoneActorIds();
    this.actors = ids.map((id) => game.actors.get(id)).filter(Boolean);
    const wanted = pickActor(ids, this.actor?.id ?? getSetting<string>(S.LAST_ACTOR));
    // initial: also when there is no character at all (wanted and current are both undefined), the page must say so
    if (initial || wanted !== this.actor?.id) void this.selectActor(wanted);
    else this.renderHeader();
  }

  // ---------------------------------------------------------------- DOM

  private buildDom() {
    this.root = document.createElement("div");
    this.root.id = "bmp-root";
    // Lets css/systems/<id>.css scope a fix to one game system only, e.g. #bmp-root.bmp-system-dnd5e.
    const systemId = String(game.system?.id ?? "").replace(/[^a-z0-9-]/gi, "");
    if (systemId) this.root.classList.add(`bmp-system-${systemId}`);
    this.root.innerHTML = `
      <header class="bmp-header">
        <button type="button" class="bmp-exit"><i class="fa-solid fa-xmark"></i></button>
        <button type="button" class="bmp-actor">
          <img class="bmp-avatar" alt="">
          <span class="bmp-actor-name"></span>
          <i class="fa-solid fa-chevron-down bmp-caret"></i>
        </button>
      </header>
      <div class="bmp-pages">
        <section class="bmp-page bmp-sheet-page"></section>
        <section class="bmp-page bmp-grid-page">
          <canvas class="bmp-pad"></canvas>
          <div class="bmp-status"></div>
        </section>
      </div>
      <nav class="bmp-tabs">
        <button type="button" data-page="0"><i class="fa-solid fa-scroll"></i><span></span></button>
        <button type="button" data-page="1"><i class="fa-solid fa-table-cells"></i><span></span></button>
      </nav>
      <div class="bmp-drawer" hidden>
        <div class="bmp-scrim"></div>
        <div class="bmp-panel"></div>
      </div>`;
    document.body.appendChild(this.root);

    this.pages = this.root.querySelector(".bmp-pages")!;
    this.sheetPage = this.root.querySelector(".bmp-sheet-page")!;
    // Elements with a tooltip take touches (css): a tap shows their info (SheetTips). Swallow everything that would
    // act on them before the sheet's own listeners see it: the sheet stays read-only, only the tabs work.
    this.tips = new SheetTips(this.sheetPage, this.root.querySelector(".bmp-tabs")!, () => this.actor);
    // Hit points and hit dice: double-tap the bar and slide. Before the listeners below, so it can swallow the click
    // that ends a slide.
    new SheetSliders(
      this.sheetPage,
      () => this.actor,
      () => this.tips.close(true),
    );
    for (const type of ["click", "dblclick", "auxclick", "contextmenu", "pointerdown", "mousedown", "dragstart"]) {
      this.sheetPage.addEventListener(
        type,
        (e) => {
          const target = e.target as Element | null;
          if (target?.closest?.("nav.tabs")) {
            if (type === "click") this.tips.close();
            return;
          }
          // a container or the Party Stash item: it opens in the panel; anything else shows its info
          if (type === "click" && !this.tapLevel(target, this.sheetPage, this.actor)) this.tips.tap(target);
          e.stopPropagation();
          // pointerdown only has to stay away from the sheet's handlers; for the rest also cancel the browser's own
          // reaction (mousedown: focusing an input, which would pop up the keyboard; contextmenu: the long-press menu)
          if (type !== "pointerdown") e.preventDefault();
        },
        true,
      );
    }
    this.actorBtn = this.root.querySelector(".bmp-actor")!;
    this.drawer = this.root.querySelector(".bmp-drawer")!;
    this.canvasEl = this.root.querySelector(".bmp-pad")!;
    this.ctx = this.canvasEl.getContext("2d")!;
    this.status = this.root.querySelector(".bmp-status")!;
    this.root.querySelector(".bmp-exit")!.setAttribute("aria-label", t("exit"));

    const tabs = this.root.querySelectorAll<HTMLButtonElement>(".bmp-tabs button");
    tabs[0].querySelector("span")!.textContent = t("tabSheet");
    tabs[1].querySelector("span")!.textContent = t("tabGrid");
    this.buildPanel();
    tabs.forEach((b) =>
      b.addEventListener("click", () =>
        this.pages.scrollTo({ left: Number(b.dataset.page) * this.pages.clientWidth, behavior: "smooth" }),
      ),
    );
    this.pages.addEventListener("scroll", () => {
      const page = Math.round(this.pages.scrollLeft / Math.max(1, this.pages.clientWidth));
      if (page !== 0) this.tips.close(true);
      tabs.forEach((b, i) => b.classList.toggle("active", i === page));
    });
    tabs[0].classList.add("active");

    this.root.querySelector(".bmp-exit")!.addEventListener("click", () => this.confirmExit());
    this.actorBtn.addEventListener("click", () => this.openPicker());
    // a tap beside the panel closes it; not while an action on a body runs (its result comes into it)
    this.drawer.querySelector(".bmp-scrim")!.addEventListener("click", () => {
      if (!this.running) this.closeDrawer();
    });

    this.canvasEl.addEventListener("pointerdown", (e) => this.onDown(e));
    this.canvasEl.addEventListener("pointermove", (e) => this.onMove(e));
    this.canvasEl.addEventListener("pointerup", (e) => this.onUp(e));
    this.canvasEl.addEventListener("pointercancel", (e) => this.onUp(e, true));
    // The pad works with pointer events only. After a touch the browser still sends a click where the finger was: a
    // tap that opened a panel (a body's list) would land on the panel's backdrop and close it at once. No click.
    this.canvasEl.addEventListener("touchend", (e) => e.preventDefault(), { passive: false });
  }

  private resize() {
    const rect = this.canvasEl.getBoundingClientRect();
    if (!rect.width) return;
    const dpr = window.devicePixelRatio || 1;
    // Square cells, as big as fit both minimums. Whichever side has room left over gets extra cells.
    this.cellPx = Math.max(1, Math.floor(Math.min(rect.width / this.minCols, rect.height / MIN_ROWS)));
    this.cols = Math.max(1, Math.floor(rect.width / this.cellPx));
    this.rows = Math.max(1, Math.floor(rect.height / this.cellPx));
    this.canvasEl.width = Math.round(rect.width * dpr);
    this.canvasEl.height = Math.round(rect.height * dpr);
    this.ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    this.draw();
  }

  private renderHeader() {
    const a = this.actor;
    this.actorBtn.querySelector<HTMLImageElement>(".bmp-avatar")!.src = a?.img ?? "";
    this.actorBtn.querySelector(".bmp-actor-name")!.textContent = a?.name ?? t("noCharacterShort");
    this.actorBtn.classList.toggle("bmp-empty", !a);
    this.actorBtn.classList.toggle("bmp-single", this.actors.length < 2);
    this.actorBtn.disabled = this.actors.length < 2;
  }

  // ------------------------------------------------------------- drawer

  /** A panel over the page: from the bottom, or (top) dropping down over the top, the header too. */
  private openDrawer(html: string, top = false): HTMLElement {
    this.tips?.close();
    // whatever opens now replaces a level shown (openLevel sets it again)
    this.shown = undefined;
    this.releaseStashSheet();
    const panel = this.drawer.querySelector<HTMLElement>(".bmp-panel")!;
    panel.innerHTML = html;
    this.drawer.classList.toggle("bmp-top", top);
    this.drawer.hidden = false;
    return panel;
  }

  private closeDrawer() {
    this.drawer.hidden = true;
    this.shown = undefined;
    this.panelTips?.close(true);
    this.releaseStashSheet();
  }

  // ------------------------------------------------------- stash, containers

  /**
   * The panel's levels: the stash (Beaver's Party Stash, a tap on the Party Stash item) and containers. A tap on a
   * container opens it in its place, on an item its card; the arrow goes back. It follows what it shows.
   */
  private buildPanel() {
    const tabBar = this.root.querySelector<HTMLElement>(".bmp-tabs")!;
    const panel = this.drawer.querySelector<HTMLElement>(".bmp-panel")!;
    this.panelTips = new SheetTips(panel, tabBar, () => this.shown && actorOf(this.shown.level));
    const onTap = (target: Element | null) => {
      if (!this.shown) return;
      if (target?.closest?.(".bmp-back")) {
        const trail = this.shown.trail;
        return this.openLevel(trail[trail.length - 1], trail.slice(0, -1));
      }
      if (!this.tapLevel(target, panel, actorOf(this.shown.level))) this.panelTips.tap(target);
    };
    panel.addEventListener("click", (e) => onTap(e.target as Element | null));
    // Party Stash's own sheet in the panel is read-only, as the character's: nothing reaches its listeners (Take, the
    // shares, dragging); a tap shows a card or opens a container
    for (const type of ["click", "dblclick", "auxclick", "contextmenu", "pointerdown", "mousedown", "dragstart"]) {
      panel.addEventListener(
        type,
        (e) => {
          const target = e.target as Element | null;
          if (!target?.closest?.(".bmp-stash-window")) return;
          if (type === "click") onTap(target);
          e.stopPropagation();
          if (type !== "pointerdown") e.preventDefault();
        },
        true,
      );
    }
    watchActors(
      (actor) => !!this.shown && [...this.shown.trail, this.shown.level].some((l) => actorOf(l) === actor),
      () => this.refreshPanel(),
    );
  }

  /** a tap on a container's row or the Party Stash item (on the sheet or in the panel): it opens. Whether it did */
  private tapLevel(target: Element | null, within: HTMLElement, actor: any): boolean {
    const row = target?.closest?.<HTMLElement>("[data-item-id]");
    if (!row || !within.contains(row)) return false;
    const item = actor?.items?.get(row.dataset.itemId);
    const level: Level | undefined = isCarrier(item)
      ? visibleStash()
        ? STASH
        : undefined
      : isContainer(item)
        ? item
        : undefined;
    if (!level) return false;
    const inPanel = !!this.shown && within === this.drawer.querySelector(".bmp-panel");
    this.openLevel(level, inPanel ? [...this.shown!.trail, this.shown!.level] : []);
    return true;
  }

  /** A level in the panel: the stash or what is in a container. Read-only. keep: the same level again (scroll stays) */
  private openLevel(level: Level, trail: Level[] = [], keep = false) {
    this.panelTips?.close(true);
    const panel = this.drawer.querySelector<HTMLElement>(".bmp-panel")!;
    const scroll = keep ? panel.scrollTop : 0;
    const nameOf = (l: Level) => (l === STASH ? visibleStash()?.name : l.name);
    const back = trail.length
      ? `<button type="button" class="bmp-back" aria-label="${esc(t("back"))}"><i class="fa-solid fa-arrow-left"></i></button>`
      : "";
    const path = `<h2 class="bmp-path">${back}<span>${trail.map((l) => esc(nameOf(l))).join(CHEVRON)}${trail.length ? CHEVRON : ""}${esc(nameOf(level))}</span></h2>`;
    if (level === STASH && ownStashSheet()) {
      // Party Stash's own sheet (it names the stash); the path only when there is a way back
      if (!(keep && this.stashSheet)) {
        this.openDrawer(trail.length ? path : "");
        void this.showStashSheet(visibleStash());
      }
    } else if (level === STASH) {
      // the stash's own header names it; the path only when there is a way back
      this.openDrawer(`${trail.length ? path : ""}${stashHtml(visibleStash())}`);
    } else {
      const items = level.parent?.items?.contents ?? [];
      const contents = sorted(contentsOf(level, items, gameSystem().containerIdOf));
      this.openDrawer(`${path}
        <div class="bmp-rows">${contents.map((i) => itemRow(i, items)).join("") || `<p class="bmp-none">${esc(t("containerEmpty"))}</p>`}</div>`);
    }
    panel.scrollTop = scroll;
    this.shown = { level, trail };
  }

  /** Party Stash's sheet drawn and moved into the panel (it draws itself again when the stash changes) */
  private async showStashSheet(stash: any) {
    const sheet = stash?.sheet;
    if (!sheet) return;
    this.stashSheet = sheet;
    try {
      await sheet.render({ force: true });
    } catch (e) {
      console.error(`${MODULE_ID} | could not render the stash`, e);
    }
    // the panel moved on meanwhile
    if (this.stashSheet !== sheet) return void sheet.close({ animate: false }).catch(() => {});
    this.adoptStashSheet();
  }

  /** the stash's sheet in the panel, read-only (css), its rows with the item's card where the system has one */
  private adoptStashSheet() {
    const raw = this.stashSheet?.element;
    const el: HTMLElement | undefined = raw instanceof HTMLElement ? raw : raw?.[0];
    if (!el) return;
    const panel = this.drawer.querySelector<HTMLElement>(".bmp-panel")!;
    if (el.parentElement !== panel) {
      el.classList.add("bmp-stash-window");
      panel.append(el);
    }
    const stash = this.stashSheet.document;
    el.querySelectorAll<HTMLElement>("[data-item-id]").forEach((row) => {
      const item = stash?.items?.get(row.dataset.itemId);
      const tip = item && !row.dataset.tooltipHtml ? gameSystem().itemCardTooltip(item) : undefined;
      if (tip) row.dataset.tooltipHtml = tip;
    });
  }

  /** the stash's sheet leaves the panel: closed, so it does not open as a window when the stash changes */
  private releaseStashSheet() {
    const sheet = this.stashSheet;
    if (!sheet) return;
    this.stashSheet = undefined;
    void sheet.close({ animate: false }).catch(() => {});
  }

  /** what the panel shows changed: drawn again where it is; gone (or no longer visible): closed */
  private refreshPanel() {
    if (!this.shown || this.drawer.hidden) return;
    const fresh = (l: Level): Level | undefined =>
      l === STASH ? (visibleStash() ? STASH : undefined) : l.parent?.items?.get(l.id);
    const levels = [...this.shown.trail, this.shown.level].map(fresh);
    if (levels.some((l) => !l)) return this.closeDrawer();
    this.openLevel(levels.pop()!, levels as Level[], true);
  }

  private openPicker() {
    if (this.running) return; // the waiting screen stays until its result
    const items = this.actors
      .map(
        (a) => `<button type="button" class="bmp-item ${a.id === this.actor?.id ? "current" : ""}" data-id="${a.id}">
          <img class="bmp-avatar" src="${esc(a.img)}" alt=""><span>${esc(a.name)}</span>
          <i class="fa-solid fa-check"></i></button>`,
      )
      .join("");
    const panel = this.openDrawer(`<h2>${esc(t("chooseCharacter"))}</h2><div class="bmp-list">${items}</div>`, true);
    panel.querySelectorAll<HTMLElement>(".bmp-item").forEach((b) =>
      b.addEventListener("click", () => {
        this.closeDrawer();
        if (b.dataset.id !== this.actor?.id) void this.selectActor(b.dataset.id);
      }),
    );
  }

  private confirmExit() {
    if (this.running) return;
    const panel = this.openDrawer(`
      <h2>${esc(t("exitTitle"))}</h2>
      <p>${esc(t("exitText"))}</p>
      <div class="bmp-row">
        <button type="button" class="bmp-stay">${esc(t("exitStay"))}</button>
        <button type="button" class="bmp-leave">${esc(t("exitLeave"))}</button>
      </div>`);
    panel.querySelector(".bmp-stay")!.addEventListener("click", () => this.closeDrawer());
    panel.querySelector(".bmp-leave")!.addEventListener("click", () => void this.exit());
  }

  /**
   * Back to the normal Foundry client: switch the canvas back on (phone mode had it off) and reload without phone
   * mode. Only for that one page load, the next reload is a phone again.
   */
  private async exit() {
    if (this.state !== "idle") this.cancel();
    setExitedPhone();
    await releaseCanvas();
    location.reload();
  }

  // -------------------------------------------------------------- actor

  /** Make `id` the character of both pages: sheet and grid. */
  private async selectActor(id?: string) {
    if (this.state !== "idle") this.cancel();
    this.tips.close();
    const prev = this.actor;
    this.actor = id ? game.actors.get(id) : undefined;
    this.token = undefined;
    this.renderHeader();
    this.sheetPage.replaceChildren();
    if (prev && prev !== this.actor) await prev.sheet?.close({ animate: false }).catch(() => {});
    if (!this.actor) {
      this.showNote(t("noCharacter"));
      return this.setStatus(t("noCharacter"));
    }
    game.settings.set(MODULE_ID, S.LAST_ACTOR, this.actor.id).catch(() => {});
    this.setStatus(t("hint"));
    try {
      await this.actor.sheet.render({ force: true });
    } catch (e) {
      console.error(`${MODULE_ID} | could not render the sheet`, e);
      return this.showNote(t("sheetFailed", { error: String((e as Error)?.message ?? e) }));
    }
    this.adoptSheet();
    if (!this.sheetPage.firstElementChild) {
      console.error(`${MODULE_ID} | the sheet rendered but has no element`, this.actor.sheet);
      this.showNote(t("sheetMissing"));
    }
  }

  private showNote(text: string) {
    const note = document.createElement("p");
    note.className = "bmp-note";
    note.textContent = text;
    this.sheetPage.replaceChildren(note);
  }

  /** Move Foundry's sheet window into our page, read-only via CSS. */
  private adoptSheet() {
    // v13+ gives a plain element, older applications a jQuery object. Never index an element: a <form> (which
    // actor sheets are) answers element[0] with its first input field.
    const raw = this.actor?.sheet?.element;
    const el: HTMLElement | undefined = raw instanceof HTMLElement ? raw : raw?.[0];
    if (el && el.parentElement !== this.sheetPage) {
      el.classList.add("bmp-sheet-window");
      this.sheetPage.replaceChildren(el);
    }
  }

  // ------------------------------------------------------------- pointer

  private cellAt(e: PointerEvent): Cell {
    const rect = this.canvasEl.getBoundingClientRect();
    const cx = Math.min(this.cols - 1, Math.max(0, Math.floor((e.clientX - rect.left) / this.cellPx)));
    const cy = Math.min(this.rows - 1, Math.max(0, Math.floor((e.clientY - rect.top) / this.cellPx)));
    return [cx, cy];
  }

  /** Same as cellAt, but the exact fractional position (cell N spans [N, N+1)), for the diagonal-biased
   * quantizer in extendPathToward - see the comment on nextStep for why this can't just floor per axis. */
  private rawCellAt(e: PointerEvent): [number, number] {
    const rect = this.canvasEl.getBoundingClientRect();
    const rx = Math.min(this.cols, Math.max(0, (e.clientX - rect.left) / this.cellPx));
    const ry = Math.min(this.rows, Math.max(0, (e.clientY - rect.top) / this.cellPx));
    return [rx - this.start[0], ry - this.start[1]];
  }

  private onDown(e: PointerEvent) {
    if (!this.actor || this.state === "turning" || this.state === "dragging" || this.state === "moving") return;
    if (this.state === "door" || this.state === "doorDrag") return; // waiting for the table, or a second finger
    const cell = this.cellAt(e);
    if (this.state === "armed" && this.fan) {
      const i = fanHit(this.fan.layout, this.cellPoint(e));
      if (i !== undefined) {
        this.downCell = undefined;
        return this.chooseFan(this.fan.items[i]);
      }
      this.disarm(); // anywhere else: the fan goes, this touch counts as a fresh one
    }
    if (this.state === "armed" && this.hoverDir && sameCell(cell, this.neighbour(this.hoverDir))) {
      this.downCell = undefined; // decided on release: a tap, or the end of a door drag
      const targets = this.hoveredTargets();
      if (!this.hovered() && targets) {
        this.disarm();
        return this.openActions(targets);
      }
      return this.grabDoor(e);
    }
    // Anywhere else: the door and arrow go, and this touch counts as a fresh one (e.g. the first of a double tap).
    if (this.state === "armed" || this.state === "doorFx") this.disarm();
    const tap = this.lastTap;
    const double = !!tap && performance.now() - tap.time < DOUBLE_TAP_MS;
    this.downCell = undefined;
    if (this.state === "idle" && double && sameCell(tap!.cell, cell)) return this.startDrag(e, cell);
    if (this.state === "pending" && double && !this.isDestination(cell)) {
      this.lastTap = undefined;
      return this.cancel();
    }
    this.downCell = cell; // decided on release: a tap only if the finger stays on this cell
    if (this.state === "idle") this.startTurn(e, cell);
  }

  /** A single press: nothing happens until the finger leaves the cell's centre, then the token faces the finger. */
  private startTurn(e: PointerEvent, cell: Cell) {
    this.canvasEl.setPointerCapture(e.pointerId);
    this.state = "turning";
    this.start = cell;
    this.seat = currentSeat();
    this.turnAngle = undefined;
    this.around = [];
    this.actions = [];
    this.hoverDir = undefined;
    this.closeFan();
    const msg = { type: "locate", userId: game.user.id, actorId: this.actor.id, seq: ++this.locateSeq };
    game.socket.emit(SOCKET_NAME, msg);
    this.draw();
  }

  private turnToward(e: PointerEvent) {
    const rect = this.canvasEl.getBoundingClientRect();
    const [cx, cy] = this.px(this.start);
    const dx = e.clientX - rect.left - cx;
    const dy = e.clientY - rect.top - cy;
    if (this.fan && this.fanPointer(e)) return this.draw(); // the token keeps facing the cell meanwhile
    this.hoverOver(this.cellAt(e));
    if (Math.hypot(dx, dy) < this.cellPx * TURN_DEAD_ZONE) return this.draw();
    this.turnAngle = Math.atan2(dy, dx);
    this.downCell = undefined; // this press turned, it is no tap any more
    this.sendTurn();
    this.draw();
  }

  /** Throttled like the path: at most one token update per interval, always ending with the latest angle. */
  private sendTurn() {
    if (this.turnTimer) return;
    const wait = Math.max(0, SEND_INTERVAL_MS - (performance.now() - (this.turnSent ?? 0)));
    this.turnTimer = window.setTimeout(() => {
      this.turnTimer = undefined;
      this.turnSent = performance.now();
      this.applyTurn();
    }, wait);
  }

  private applyTurn() {
    if (this.turnAngle === undefined || !this.token?.parent) return;
    // Foundry's rotation 0 faces down (token art looks south) and grows clockwise, screen angle 0 points right.
    const angle = angleToTable(this.turnAngle, this.seat);
    const rotation = Math.round(((((angle * 180) / Math.PI - 90) % 360) + 360) % 360);
    if (this.token.rotation === rotation) return;
    this.token
      .update({ rotation })
      .catch((err: unknown) => console.warn(`${MODULE_ID} | could not turn the token`, err));
  }

  private onLocated(msg: LocatedMessage) {
    if (msg.actorId !== this.actor?.id) return;
    if (!msg.ok) {
      if (this.state === "turning") this.setStatus(t(`err.${msg.error}`));
      return;
    }
    this.token = game.scenes.get(msg.sceneId)?.tokens.get(msg.tokenId);
    if (!this.token) {
      if (this.state === "turning") this.setStatus(t("err.no-token"));
      return;
    }
    if (this.state !== "turning") return;
    this.around = aroundToPad(sanitizeAround(msg.around), this.seat);
    this.showFan();
    this.sendTurn();
    this.draw(); // the finger may already be on a neighbour whose walls just arrived
  }

  // -------------------------------------------------------------- doors

  /** The pad cell of a neighbour direction. */
  private neighbour(dir: Cell): Cell {
    return [this.start[0] + dir[0], this.start[1] + dir[1]];
  }

  /** What the table reported for the neighbour the finger is on, if it is on one. */
  private hovered(): AroundDir | undefined {
    const d = this.hoverDir;
    return d && this.around.find((a) => sameCell(a.dir, d));
  }

  /** Only the 8 cells next to the touched one count. Own cell or further away: nothing is shown. */
  private hoverOver(cell: Cell) {
    const dir: Cell = [cell[0] - this.start[0], cell[1] - this.start[1]];
    const next = Math.max(Math.abs(dir[0]), Math.abs(dir[1])) === 1 ? dir : undefined;
    if (next && this.hoverDir && sameCell(next, this.hoverDir)) return;
    if (!next && !this.hoverDir) return;
    this.hoverDir = next;
    if (this.hovered() || this.hoveredTargets()) navigator.vibrate?.(10);
    this.showFan();
  }

  /** The door extension that moves the hovered door, if any, with its description of it. */
  private motion(): { ext: DoorExtension; motion: NonNullable<AroundDir["door"]["motion"]> } | undefined {
    const motion = this.hovered()?.door.motion;
    const ext = doorExtension(motion?.ext);
    return motion && ext ? { ext, motion } : undefined;
  }

  /** The finger, relative to the touched cell's centre in cells: the frame the door segments are in. */
  private padPoint(e: PointerEvent): Point {
    const [rx, ry] = this.rawCellAt(e);
    return { x: rx - 0.5, y: ry - 0.5 };
  }

  /** A shown door after its wall changed: open state and, for a moving door, how far. */
  private refreshDoor(shown: AroundDir, wall: any) {
    shown.door.open = wall.ds === CONST.WALL_DOOR_STATES.OPEN;
    const motion = shown.door.motion;
    const described = motion && describeDoor(wall);
    if (motion && described?.extension.id === motion.ext) motion.amount = described.amount;
  }

  /** Pressed on the armed door. Nothing happens yet: releasing taps it, sliding drags it. */
  private grabDoor(e: PointerEvent) {
    this.canvasEl.setPointerCapture(e.pointerId);
    const door = this.hovered()?.door;
    const amount = door?.open && door.motion ? door.motion.amount : 0;
    this.doorGrab = { pointer: this.padPoint(e), amount, moved: false };
    this.dragAmount = undefined;
    this.state = "doorDrag";
    this.draw();
  }

  /** A door a door extension moves follows the finger, only on this phone until released. */
  private dragDoor(e: PointerEvent) {
    const found = this.motion();
    const grab = this.doorGrab;
    if (!found || !grab) return;
    const p = this.padPoint(e);
    if (!grab.moved && Math.hypot(p.x - grab.pointer.x, p.y - grab.pointer.y) < DOOR_DRAG_DEAD_ZONE) return;
    grab.moved = true;
    try {
      const amount = found.ext.amountToward(found.motion.config, found.motion.c, p, grab);
      // a short tick every 5 degrees or percent
      if (Math.floor(amount / 5) !== Math.floor((this.dragAmount ?? -5) / 5)) navigator.vibrate?.(5);
      this.dragAmount = amount;
    } catch (err) {
      console.error(`${MODULE_ID} | door extension ${found.ext.id} could not follow the finger`, err);
    }
    this.draw();
  }

  private releaseDoor(cancelled: boolean) {
    const grab = this.doorGrab;
    const amount = this.dragAmount;
    const found = this.motion();
    this.doorGrab = undefined;
    this.dragAmount = undefined;
    this.state = "armed";
    if (cancelled) return this.draw();
    if (!grab?.moved || amount === undefined || !found) return this.useDoor(); // a tap
    if (amount < found.ext.closeBelow) return this.useDoor(false);
    this.useDoor(true, amount);
  }

  /** Open (to `amount`, all the way without one) or close the hovered door. By default the other way round. */
  private useDoor(open?: boolean, amount?: number) {
    const door = this.hovered()?.door;
    if (!door) return this.disarm();
    open ??= !door.open;
    // Like Foundry itself: a paused game lets players turn but not use doors. No need to ask the table.
    if (game.paused && !game.user.isGM) return this.doorFeedback(true, t("door.paused"));
    this.state = "door";
    const msg: DoorMessage = {
      type: "door",
      userId: game.user.id,
      actorId: this.actor.id,
      seq: ++this.doorSeq,
      wallId: door.id,
      open,
      ...(open && amount !== undefined ? { amount } : {}),
    };
    game.socket.emit(SOCKET_NAME, msg);
    navigator.vibrate?.(15);
    clearTimeout(this.doorTimer);
    this.doorTimer = window.setTimeout(() => {
      if (this.state === "door") this.doorFeedback(true, t("noTable"));
    }, RESULT_TIMEOUT_MS);
    this.draw();
  }

  private onDoorResult(msg: DoorResultMessage) {
    if (this.state !== "door" || msg.seq !== this.doorSeq) return;
    clearTimeout(this.doorTimer);
    const door = this.hovered()?.door;
    if (msg.ok) {
      if (door && typeof msg.open === "boolean") door.open = msg.open;
      const shown = this.hovered();
      const wall = shown && this.token?.parent?.walls.get(shown.door.id);
      if (shown && wall) this.refreshDoor(shown, wall);
      return this.doorFeedback(false);
    }
    this.doorFeedback(true, t(`door.${msg.error}`));
  }

  /** Show how it went, then let arrow, walls and door fade out. A denied door shakes, and the phone too. */
  private doorFeedback(deny: boolean, text?: string) {
    this.state = "doorFx";
    this.fx = { deny, text, since: performance.now() };
    if (deny) navigator.vibrate?.([60, 40, 60]);
    if (text) this.setStatus(text);
    cancelAnimationFrame(this.fxFrame ?? 0);
    const frame = () => {
      if (this.state !== "doorFx") return;
      if (performance.now() - this.fx!.since >= DOOR_HOLD_MS + DOOR_FADE_MS) return this.disarm();
      this.draw();
      this.fxFrame = requestAnimationFrame(frame);
    };
    this.fxFrame = requestAnimationFrame(frame);
  }

  /** Drop door, walls and arrow, back to idle. */
  private disarm() {
    cancelAnimationFrame(this.fxFrame ?? 0);
    clearTimeout(this.doorTimer);
    const hadText = !!this.fx?.text;
    this.fx = undefined;
    this.closeFan();
    this.hoverDir = undefined;
    this.turnAngle = undefined;
    this.state = "idle";
    if (hadText) this.setStatus(this.actor ? t("hint") : t("noCharacter"));
    this.draw();
  }

  /** 1 while the door result shows, then down to 0 over the fade. */
  private fxAlpha(): number {
    if (!this.fx) return 1;
    const fading = performance.now() - this.fx.since - DOOR_HOLD_MS;
    return fading <= 0 ? 1 : Math.max(0, 1 - fading / DOOR_FADE_MS);
  }

  /** Foundry's own door icon (it may be changed in CONFIG), loaded once. Undefined until it is ready. */
  private doorIcon(open: boolean): HTMLImageElement | undefined {
    const icons = CONFIG.controlIcons ?? {};
    const src: string | undefined = open ? icons.doorOpen : icons.doorClosed;
    if (!src) return undefined;
    let img = this.icons.get(src);
    if (!img) {
      img = new Image();
      img.onload = () => this.draw();
      img.src = src;
      this.icons.set(src, img);
    }
    return img.complete && img.naturalWidth ? img : undefined;
  }

  // ------------------------------------------------------------ actions

  /** The tokens next to the character and what crafting lets it do on them. Only for the press that asked. */
  private onActions(msg: ActionsMessage) {
    if (msg.actorId !== this.actor?.id || msg.seq !== this.locateSeq) return;
    if (this.state !== "turning" && this.state !== "armed") return;
    if (msg.error === "observer") this.setStatus(t("actions.observer", { name: this.actor.name }));
    this.actions = actionsToPad(sanitizeActions(msg.dirs), this.seat);
    if (this.hoveredTargets()) navigator.vibrate?.(10);
    // released already (armed on the door alone): the bodies there came late, the fan opens for a tap
    if (this.state === "armed" && !this.fan && this.hoverDir) this.openFan(this.hoverDir);
    else this.showFan();
    this.draw();
  }

  // ---------------------------------------------------------------- fan

  /** Everything on one neighbour cell the player can use: the door in that direction first, then the tokens. */
  private fanItems(dir: Cell): FanItem[] {
    const items: FanItem[] = this.around.some((a) => sameCell(a.dir, dir)) ? [{ door: true }] : [];
    for (const target of this.actions.find((a) => sameCell(a.dir, dir))?.targets ?? [])
      items.push({ door: false, target });
    return items;
  }

  /** The finger is on a cell with several things: their fan opens at once, nothing of them shows before. */
  private showFan() {
    const dir = this.hoverDir;
    if (this.state === "turning" && dir && !this.fan) this.openFan(dir);
  }

  /** Rings for every thing on the cell, on an arc beyond it. Only with more than one. */
  private openFan(dir: Cell) {
    const items = this.fanItems(dir);
    if (items.length < 2) return;
    const layout = fanLayout(this.start, this.neighbour(dir), items.length, this.cols, this.rows);
    this.fan = { dir, items, layout };
    this.fanHover = undefined;
    // where the rings are, in pad pixels: lets a test (and the browser's inspector) find them
    this.canvasEl.dataset.fan = JSON.stringify(
      items.map((it, i) => ({
        name: it.door ? "door" : it.target.name,
        x: Math.round(layout.centres[i].x * this.cellPx),
        y: Math.round(layout.centres[i].y * this.cellPx),
      })),
    );
    this.draw();
  }

  private closeFan() {
    this.fan = undefined;
    this.fanHover = undefined;
    delete this.canvasEl?.dataset.fan;
  }

  /** The finger, in pad cells (cell N spans [N, N+1)). */
  private cellPoint(e: PointerEvent): Point {
    const rect = this.canvasEl.getBoundingClientRect();
    return { x: (e.clientX - rect.left) / this.cellPx, y: (e.clientY - rect.top) / this.cellPx };
  }

  /**
   * The finger while a fan is open. On a ring: that one is picked. On the fan's cell or out in the open: the fan
   * stays. Back on the own cell or on another neighbour: the fan closes and turning goes on (false).
   */
  private fanPointer(e: PointerEvent): boolean {
    const fan = this.fan!;
    const i = fanHit(fan.layout, this.cellPoint(e));
    if (i !== undefined) {
      if (i !== this.fanHover) navigator.vibrate?.(10);
      this.fanHover = i;
      return true;
    }
    this.fanHover = undefined;
    const cell = this.cellAt(e);
    const dir: Cell = [cell[0] - this.start[0], cell[1] - this.start[1]];
    const ring = Math.max(Math.abs(dir[0]), Math.abs(dir[1]));
    if (ring === 1 && sameCell(dir, fan.dir)) return true;
    if (ring > 1) return true;
    this.closeFan();
    return false;
  }

  /** A ring was picked: then it goes on as if that thing were alone on the cell. */
  private chooseFan(item: FanItem) {
    const dir = this.fan!.dir;
    this.closeFan();
    if (!item.door) {
      this.disarm();
      return this.openActions([item.target]);
    }
    navigator.vibrate?.(10);
    this.hoverDir = dir;
    this.state = "armed"; // the door alone: a tap opens or closes it, press and slide drags it
    this.draw();
  }

  /** The tokens with actions on the neighbour the finger is on. A door in that direction comes first. */
  private hoveredTargets(): ActionTarget[] | undefined {
    const d = this.hoverDir;
    return d && this.actions.find((a) => sameCell(a.dir, d))?.targets;
  }

  /** Crafting's API, when Beaver's Crafting runs. */
  private crafting(): any {
    const api = (game as any)["beavers-crafting"];
    return typeof api?.craft === "function" ? api : undefined;
  }

  /** The list of what can be done on the tokens in one neighbour cell, one button per action. */
  private openActions(targets: ActionTarget[]) {
    const html = targets
      .map(
        (
          target,
          ti,
        ) => `<h2 class="bmp-target"><img class="bmp-avatar" src="${esc(target.img)}" alt="">${esc(target.name)}</h2>
        <div class="bmp-list">${target.actions
          .map(
            (
              a,
              ai,
            ) => `<button type="button" class="bmp-item bmp-action" data-t="${ti}" data-a="${ai}" ${a.startable ? "" : "disabled"}>
              <img class="bmp-avatar" src="${esc(a.img)}" alt="">
              <span class="bmp-action-text"><span>${esc(a.name)}</span>
              <small>${esc(a.startable ? a.check || t("actions.noCheck") : t("actions.notHere"))}</small></span>
              ${a.startable ? '<i class="fa-solid fa-bolt"></i>' : ""}</button>`,
          )
          .join("")}</div>`,
      )
      .join("");
    const panel = this.openDrawer(html);
    panel.querySelectorAll<HTMLElement>(".bmp-action").forEach((b) =>
      b.addEventListener("click", () => {
        const target = targets[Number(b.dataset.t)];
        const action = target?.actions[Number(b.dataset.a)];
        if (action?.startable) this.pickAndRun(target, action, {});
      }),
    );
  }

  /** One check step with alternatives after the other gets a button per check, then the action starts. */
  private pickAndRun(target: ActionTarget, action: TokenAction, picked: Record<number, number>) {
    const step = nextPick(action.picks, picked);
    if (!step) return void this.runAction(target, action, picked);
    const buttons = step.options
      .map(
        (o) => `<button type="button" class="bmp-item bmp-action" data-i="${o.index}">
          <span class="bmp-action-text"><span>${esc(o.check)}</span></span><i class="fa-solid fa-dice-d20"></i></button>`,
      )
      .join("");
    const panel = this
      .openDrawer(`<h2 class="bmp-target"><img class="bmp-avatar" src="${esc(action.img)}" alt="">${esc(action.name)}</h2>
      <p>${esc(t("actions.pick"))}</p><div class="bmp-list">${buttons}</div>`);
    panel
      .querySelectorAll<HTMLElement>(".bmp-action")
      .forEach((b) =>
        b.addEventListener("click", () =>
          this.pickAndRun(target, action, { ...picked, [step.step]: Number(b.dataset.i) }),
        ),
      );
  }

  /**
   * Starts the action on this mobile: the player owns the character, so crafting takes and gives here. The game
   * system rolls the checks (its roll dialog shows on the mobile), crafting posts its card to the chat as always.
   */
  private async runAction(target: ActionTarget, action: TokenAction, checkPicks: Record<number, number>) {
    const api = this.crafting();
    if (!api || this.running) return;
    this.running = true;
    navigator.vibrate?.(10);
    const head = `<h2 class="bmp-target"><img class="bmp-avatar" src="${esc(action.img)}" alt="">${esc(action.name)}</h2>`;
    // the waiting screen: what runs on which body, until the result replaces it (a tap beside it does not close it)
    const waiting = this.openDrawer(`${head}
      <div class="bmp-wait">
        <img class="bmp-avatar" src="${esc(target.img)}" alt="">
        <i class="fa-solid fa-spinner fa-spin-pulse"></i>
        <p>${esc(t("actions.working", { action: action.name, name: target.name }))}</p>
      </div>
      <p class="bmp-wait-long" hidden>${esc(t("actions.stillWaiting"))}</p>`);
    const slow = window.setTimeout(() => {
      const note = waiting.querySelector<HTMLElement>(".bmp-wait-long");
      if (note) note.hidden = false;
    }, STILL_WAITING_MS);
    let body: string;
    try {
      const picks = Object.keys(checkPicks).length ? { checkPicks } : {};
      const result = await api.craft(this.actor.uuid, action.recipeUuid, { token: target.tokenUuid, ...picks });
      body = resultHtml(result);
    } catch (e) {
      console.error(`${MODULE_ID} | could not start ${action.name}`, e);
      body = `<p class="bmp-bad">${esc(t("actions.error", { error: String((e as Error)?.message ?? e) }))}</p>`;
    } finally {
      this.running = false;
      clearTimeout(slow);
    }
    const panel = this.openDrawer(
      `${head}${body}<div class="bmp-row"><button type="button" class="bmp-stay">${esc(t("actions.ok"))}</button></div>`,
    );
    panel.querySelector(".bmp-stay")!.addEventListener("click", () => this.closeDrawer());
  }

  /** Second touch of the double tap: the finger stays down and draws the path from here. */
  private startDrag(e: PointerEvent, cell: Cell) {
    this.canvasEl.setPointerCapture(e.pointerId);
    this.lastTap = undefined;
    clearTimeout(this.tapTimer);
    this.start = cell;
    this.path = [ORIGIN];
    this.seat = currentSeat();
    this.result = undefined;
    this.state = "dragging";
    this.finalSeq = -1;
    clearTimeout(this.resultTimer);
    this.setStatus(t("waiting"));
    this.send(false, true);
    this.draw();
  }

  private onMove(e: PointerEvent) {
    if (this.state === "turning") return this.turnToward(e);
    if (this.state === "doorDrag") return this.dragDoor(e);
    if (this.state !== "dragging") return;
    const [rx, ry] = this.rawCellAt(e);
    const next = extendPathToward(this.path, rx, ry, getSetting<number>(S.MAX_STEPS));
    if (next === this.path) return;
    this.path = next;
    this.send(false);
    this.draw();
  }

  private onUp(e: PointerEvent, cancelled = false) {
    if (this.state === "doorDrag") return this.releaseDoor(cancelled);
    if (this.state !== "dragging") return this.onTap(e, cancelled);
    if (cancelled || stepCount(this.path) === 0) return this.cancel();
    this.state = "pending";
    this.finalSeq = this.seq + 1;
    this.send(true, true);
    navigator.vibrate?.(15);
    this.setStatus(t("waiting"));
    this.resultTimer = window.setTimeout(() => {
      if (this.state === "pending" && this.result?.seq !== this.finalSeq) this.setStatus(t("noTable"));
    }, RESULT_TIMEOUT_MS);
    this.draw();
  }

  /** A touch that did not draw: on the destination it moves, anywhere else it may be the first half of a double tap. */
  private onTap(e: PointerEvent, cancelled: boolean) {
    if (this.state === "turning") {
      if (this.fan) {
        const fan = this.fan;
        if (!cancelled && this.fanHover !== undefined) return this.chooseFan(fan.items[this.fanHover]);
        // released on the cell itself: the fan stays and waits for a tap on a ring; anywhere else it goes
        if (!cancelled && sameCell(this.cellAt(e), this.neighbour(fan.dir))) {
          this.state = "armed";
          return this.draw();
        }
        this.closeFan();
        this.hoverDir = undefined;
      }
      // Released over a door or a token with actions: they and the arrow stay until the next tap, on them it is used.
      // Several things there and no fan yet (released quickly): the fan opens and waits for a tap.
      if (!cancelled && (this.hovered() || this.hoveredTargets())) {
        this.state = "armed";
        this.openFan(this.hoverDir!);
        return this.draw();
      }
      this.state = "idle";
      this.turnAngle = undefined;
      this.hoverDir = undefined;
      this.draw();
    }
    const cell = this.downCell;
    this.downCell = undefined;
    if (!cell || cancelled || !sameCell(cell, this.cellAt(e))) return;
    if (this.state === "pending" && this.isDestination(cell)) return void this.commit();
    this.lastTap = { cell, time: performance.now() };
    // mark the armed cell until the double tap window closes
    clearTimeout(this.tapTimer);
    this.tapTimer = window.setTimeout(() => {
      this.lastTap = undefined;
      this.draw();
    }, DOUBLE_TAP_MS);
    this.draw();
  }

  /** The table answered the final path and `cell` is where the walk ends (or where the finger was released). */
  private isDestination(cell: Cell): boolean {
    const r = this.result;
    if (this.state !== "pending" || !r?.ok || !r.allowed || r.allowed < 2 || r.seq < this.finalSeq) return false;
    const abs = ([x, y]: Cell): Cell => [x + this.start[0], y + this.start[1]];
    return sameCell(cell, abs(this.path[r.allowed - 1])) || sameCell(cell, abs(this.path.at(-1)!));
  }

  // ------------------------------------------------------------- network

  /** The drawn path turned from the player's seat into the table's orientation. Same cells, same order. */
  private tablePath(): Path {
    return this.path.map((c) => toTable(c, this.seat));
  }

  private send(final: boolean, immediate = false) {
    const fire = () => {
      this.sendTimer = undefined;
      this.lastSend = performance.now();
      const msg: PathMessage = {
        type: "path",
        userId: game.user.id,
        actorId: this.actor.id,
        seq: ++this.seq,
        final,
        steps: this.tablePath(),
      };
      game.socket.emit(SOCKET_NAME, msg);
    };
    if (final || immediate) {
      clearTimeout(this.sendTimer);
      return fire();
    }
    // throttle: at most one message per interval, always ending with the latest path
    if (this.sendTimer) return;
    const wait = Math.max(0, SEND_INTERVAL_MS - (performance.now() - this.lastSend));
    this.sendTimer = window.setTimeout(fire, wait);
  }

  private onResult(msg: PathResultMessage) {
    if (this.state !== "dragging" && this.state !== "pending") return;
    if (this.result && msg.seq < this.result.seq) return; // stale answer
    this.result = msg;
    if (msg.ok) this.token = game.scenes.get(msg.sceneId)?.tokens.get(msg.tokenId) ?? this.token;
    if (!msg.ok) {
      this.setStatus(t(`err.${msg.error}`));
    } else if (this.state === "pending" && msg.seq >= this.finalSeq) {
      const key = msg.distance ? "stepsDistance" : "steps";
      const info = t(key, { steps: (msg.allowed ?? 1) - 1, distance: msg.distance, units: msg.units ?? "" });
      const cut = msg.limited ? `${t("limited")} ` : msg.blocked ? `${t("blocked")} ` : "";
      const text = `${cut}${info}`;
      this.setStatus(`${text} ${t((msg.allowed ?? 0) > 1 ? "confirmHint" : "cancelHint")}`);
    }
    this.draw();
  }

  private cancel() {
    clearTimeout(this.sendTimer);
    clearTimeout(this.resultTimer);
    this.sendTimer = undefined;
    game.socket.emit(SOCKET_NAME, { type: "clear", userId: game.user.id, moved: false });
    this.reset();
  }

  private reset() {
    cancelAnimationFrame(this.fxFrame ?? 0);
    clearTimeout(this.doorTimer);
    this.fx = undefined;
    this.closeFan();
    this.hoverDir = undefined;
    this.turnAngle = undefined;
    this.state = "idle";
    this.path = [ORIGIN];
    this.result = undefined;
    this.setStatus(this.actor ? t("hint") : t("noCharacter"));
    this.draw();
  }

  /** Walk the token along the clipped path, one straight segment at a time. */
  private async commit() {
    const r = this.result;
    if (this.state !== "pending" || !r?.ok || !r.allowed || r.allowed < 2) return;
    const token = game.scenes.get(r.sceneId)?.tokens.get(r.tokenId);
    if (!token) return this.setStatus(t("err.no-token"));
    // Like Foundry itself: a paused game lets players turn but not move. Stay pending, the tap works once unpaused.
    if (game.paused && !game.user.isGM) return this.setStatus(t("paused"));

    this.state = "moving"; // ignore touches until the walk is done
    warmRegions(token.parent);
    const walk = this.tablePath().slice(0, r.allowed);
    const way = toWaypoints(walk);
    const delay = getSetting<number>(S.STEP_DELAY);
    const at = (c: Cell) => ({ x: r.originX! + c[0] * r.cell!, y: r.originY! + c[1] * r.cell! });
    let steps = stepCount(walk);
    try {
      if (typeof token.move === "function") {
        // v14: one movement along all waypoints. The promise resolves when the animation on this client is done,
        // and this client has no canvas, so never wait longer than the walk should take.
        await Promise.race([token.move(way.slice(1).map(at)), sleep(steps * delay + 2000)]);
      } else {
        // v13: no movement API, chain plain updates segment by segment.
        for (let i = 1; i < way.length; i++) {
          const cells = Math.max(Math.abs(way[i][0] - way[i - 1][0]), Math.abs(way[i][1] - way[i - 1][1]));
          await token.update(at(way[i]));
          await sleep(cells * delay);
        }
      }
    } catch (e) {
      console.error(`${MODULE_ID} | move failed`, e);
      steps = 0;
    }
    game.socket.emit(SOCKET_NAME, { type: "clear", userId: game.user.id, moved: true, actorId: this.actor.id, steps });
    this.reset();
  }

  // ------------------------------------------------------------- drawing

  private setStatus(text: string) {
    this.status.textContent = text;
  }

  private px([cx, cy]: Cell) {
    return [(cx + 0.5) * this.cellPx, (cy + 0.5) * this.cellPx] as const;
  }

  private draw() {
    const { ctx, cellPx: c } = this;
    const w = this.cols * c;
    const h = this.rows * c;
    const css = getComputedStyle(this.root);
    ctx.clearRect(0, 0, this.canvasEl.width, this.canvasEl.height);

    ctx.strokeStyle = css.getPropertyValue("--bmp-grid").trim() || "#333";
    ctx.lineWidth = 1;
    ctx.beginPath();
    for (let x = 0; x <= this.cols; x++) {
      ctx.moveTo(x * c + 0.5, 0);
      ctx.lineTo(x * c + 0.5, h);
    }
    for (let y = 0; y <= this.rows; y++) {
      ctx.moveTo(0, y * c + 0.5);
      ctx.lineTo(w, y * c + 0.5);
    }
    ctx.stroke();

    // the table draws this user's paths in the user colour, so the pad does too
    const accent = userColor() || css.getPropertyValue("--bmp-accent").trim() || "#9b8cff";
    const doorStates: State[] = ["turning", "armed", "door", "doorFx", "doorDrag"];
    if (doorStates.includes(this.state)) {
      // the touched cell, and once the finger left its centre a small arrow toward it
      const alpha = this.fxAlpha();
      const [tx, ty] = this.start;
      ctx.globalAlpha = 0.35 * alpha;
      ctx.fillStyle = accent;
      ctx.fillRect(tx * c + 1, ty * c + 1, c - 1, c - 1);
      this.drawMarkers(css, alpha);
      this.drawAround(css, accent, alpha);
      this.drawFan(css, alpha);
      ctx.globalAlpha = alpha;
      ctx.fillStyle = accent;
      if (this.turnAngle !== undefined) {
        const [cx, cy] = this.px(this.start);
        ctx.save();
        ctx.translate(cx, cy);
        ctx.rotate(this.turnAngle);
        ctx.beginPath();
        ctx.moveTo(c * 0.4, 0);
        ctx.lineTo(-c * 0.15, -c * 0.22);
        ctx.lineTo(-c * 0.05, 0);
        ctx.lineTo(-c * 0.15, c * 0.22);
        ctx.closePath();
        ctx.fill();
        ctx.restore();
      }
      ctx.globalAlpha = 1;
      return;
    }
    if (this.state === "idle") {
      if (!this.lastTap) return;
      // first tap of the double tap: a second touch on this cell starts drawing
      const [tx, ty] = this.lastTap.cell;
      ctx.globalAlpha = 0.35;
      ctx.fillStyle = accent;
      ctx.fillRect(tx * c + 1, ty * c + 1, c - 1, c - 1);
      ctx.globalAlpha = 1;
      return;
    }
    const bad = css.getPropertyValue("--bmp-bad").trim() || "#ff6b6b";
    const abs = (p: Path) => p.map(([x, y]) => this.px([x + this.start[0], y + this.start[1]]));

    // Until the table answers, show the raw drag faintly. Afterwards the walkable part is solid and the
    // remainder the walls cut off is red.
    const cut = this.result?.ok
      ? Math.min(this.result.allowed ?? this.path.length, this.path.length)
      : this.path.length;
    const line = (pts: (readonly [number, number])[], color: string, alpha: number, width: number) => {
      if (pts.length < 2) return;
      ctx.globalAlpha = alpha;
      ctx.strokeStyle = color;
      ctx.lineWidth = width;
      ctx.lineCap = ctx.lineJoin = "round";
      ctx.beginPath();
      pts.forEach(([x, y], i) => (i ? ctx.lineTo(x, y) : ctx.moveTo(x, y)));
      ctx.stroke();
    };
    line(abs(this.path.slice(cut - 1)), bad, 0.7, c / 6);
    line(abs(this.path.slice(0, cut)), accent, this.result?.ok ? 1 : 0.45, c / 4);
    ctx.globalAlpha = 1;

    const [sx, sy] = this.px(this.start);
    ctx.fillStyle = accent;
    ctx.beginPath();
    ctx.arc(sx, sy, c / 4, 0, Math.PI * 2);
    ctx.fill();
    const end = abs(this.path.slice(0, cut)).at(-1)!;
    ctx.strokeStyle = "#fff";
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.arc(end[0], end[1], c / 3, 0, Math.PI * 2);
    ctx.stroke();
  }

  /** An image (a token's art), loaded once; undefined until it is ready. */
  private image(src: string): HTMLImageElement | undefined {
    if (!src) return undefined;
    let img = this.icons.get(src);
    if (!img) {
      img = new Image();
      img.onload = () => this.draw();
      img.src = src;
      this.icons.set(src, img);
    }
    return img.complete && img.naturalWidth ? img : undefined;
  }

  /**
   * Only what is on the neighbour cell the finger is on shows, the table is where the players look: one token the
   * character can do something on (e.g. a body to search) is a gold ring with its art and its name. A door there as
   * well, or several tokens: the fan instead (drawFan). After the door was picked: only the door.
   */
  private drawMarkers(css: CSSStyleDeclaration, alpha: number) {
    const { ctx, cellPx: c } = this;
    const gold = css.getPropertyValue("--bmp-gold").trim() || "#f2c14e";
    const dir = this.hoverDir;
    const a = dir && !this.fan && this.actions.find((x) => sameCell(x.dir, dir));
    if (!a || this.around.some((d) => sameCell(d.dir, a.dir))) return;
    const [nx, ny] = this.neighbour(a.dir);
    const [cx, cy] = [(nx + 0.5) * c, (ny + 0.5) * c];
    const r = c * 0.4;
    ctx.globalAlpha = 0.5 * alpha;
    ctx.fillStyle = gold;
    ctx.beginPath();
    ctx.arc(cx, cy, r, 0, Math.PI * 2);
    ctx.fill();
    const img = this.image(a.targets[0].img);
    if (img) {
      ctx.save();
      ctx.globalAlpha = alpha;
      ctx.beginPath();
      ctx.arc(cx, cy, r * 0.85, 0, Math.PI * 2);
      ctx.clip();
      ctx.drawImage(img, cx - r * 0.85, cy - r * 0.85, r * 1.7, r * 1.7);
      ctx.restore();
    }
    ctx.globalAlpha = alpha;
    ctx.strokeStyle = gold;
    ctx.lineWidth = Math.max(3, c / 10);
    ctx.beginPath();
    ctx.arc(cx, cy, r, 0, Math.PI * 2);
    ctx.stroke();
    this.drawLabel(a.targets.map((tg) => tg.name).join(", "), nx, ny, alpha);
    ctx.globalAlpha = 1;
  }

  /**
   * The fan: a ring per thing on the cell, on an arc beyond it, joined to the cell by a faint line. The door shows
   * Foundry's door icon, a token its art. The ring under the finger is bigger and named.
   */
  private drawFan(css: CSSStyleDeclaration, alpha: number) {
    const fan = this.fan;
    if (!fan) return;
    const { ctx, cellPx: c } = this;
    const gold = css.getPropertyValue("--bmp-gold").trim() || "#f2c14e";
    const doorColor = css.getPropertyValue("--bmp-door").trim() || "#7b7bff";
    const [nx, ny] = this.neighbour(fan.dir);
    const [ox, oy] = [(nx + 0.5) * c, (ny + 0.5) * c];
    fan.items.forEach((item, i) => {
      const p = fan.layout.centres[i];
      const [cx, cy] = [p.x * c, p.y * c];
      const hovered = this.fanHover === i;
      const r = fan.layout.radius * c * (hovered ? 1.2 : 1);
      const color = item.door ? doorColor : gold;
      ctx.globalAlpha = 0.35 * alpha;
      ctx.strokeStyle = color;
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(ox, oy);
      ctx.lineTo(cx, cy);
      ctx.stroke();
      ctx.globalAlpha = 0.9 * alpha;
      ctx.fillStyle = "#000";
      ctx.beginPath();
      ctx.arc(cx, cy, r, 0, Math.PI * 2);
      ctx.fill();
      const door = item.door ? this.around.find((a) => sameCell(a.dir, fan.dir))?.door : undefined;
      const img = item.door ? this.doorIcon(!!door?.open) : this.image(item.target.img);
      if (img) {
        ctx.save();
        ctx.globalAlpha = alpha;
        ctx.beginPath();
        ctx.arc(cx, cy, r * 0.85, 0, Math.PI * 2);
        ctx.clip();
        const k = item.door ? 0.6 : 0.85; // the door icon is drawn smaller, inside the ring
        ctx.drawImage(img, cx - r * k, cy - r * k, r * 2 * k, r * 2 * k);
        ctx.restore();
      }
      ctx.globalAlpha = alpha;
      ctx.strokeStyle = color;
      ctx.lineWidth = hovered ? Math.max(3, c / 10) : 2;
      ctx.beginPath();
      ctx.arc(cx, cy, r, 0, Math.PI * 2);
      ctx.stroke();
    });
    const i = this.fanHover;
    if (i !== undefined) {
      const item = fan.items[i];
      const p = fan.layout.centres[i];
      const r = fan.layout.radius * c * 1.2;
      const below = p.y > ny + 0.5; // away from the cell, so the label covers neither it nor the other rings
      const text = item.door ? t("fan.door") : item.target.name;
      this.drawLabelAt(text, p.x * c, p.y * c - r, p.y * c + r, alpha, below);
    }
    ctx.globalAlpha = 1;
  }

  /** A short text above (or below, at the top edge) a pad cell. */
  private drawLabel(text: string, nx: number, ny: number, alpha: number) {
    const c = this.cellPx;
    this.drawLabelAt(text, nx * c + c / 2, ny * c, (ny + 1) * c, alpha);
  }

  /**
   * A short text centred on x, above `top` (or below `bottom` when there is no room above), in pad pixels.
   * below: rather under `bottom`, when there is room.
   */
  private drawLabelAt(text: string, x: number, top: number, bottom: number, alpha: number, below = false) {
    const { ctx, cellPx: c } = this;
    ctx.font = `600 ${Math.max(12, Math.round(c * 0.32))}px sans-serif`;
    const w = ctx.measureText(text).width + 12;
    const h = Math.max(18, c * 0.5);
    const lx = Math.min(Math.max(2, x - w / 2), this.cols * c - w - 2);
    const fitsAbove = top > h + 4;
    const fitsBelow = bottom + h + 4 <= this.rows * c;
    const under = below ? fitsBelow || !fitsAbove : !fitsAbove;
    const ly = under ? bottom + 4 : top - h - 4;
    ctx.globalAlpha = 0.9 * alpha;
    ctx.fillStyle = "#000";
    ctx.beginPath();
    ctx.roundRect(lx, ly, w, h, 6);
    ctx.fill();
    ctx.fillStyle = "#fff";
    ctx.textBaseline = "middle";
    ctx.fillText(text, lx + 6, ly + h / 2);
  }

  /**
   * The door toward the neighbour the finger points at: its line where it really is (not snapped to the grid),
   * and Foundry's door icon in that neighbour cell. Plain walls are never shown.
   */
  private drawAround(css: CSSStyleDeclaration, accent: string, alpha: number) {
    const { ctx, cellPx: c, hoverDir: dir } = this;
    const around = this.hovered();
    if (!dir || !around) return;
    const [nx, ny] = this.neighbour(dir);
    const door = around.door;
    // the cell to tap
    ctx.globalAlpha = 0.6 * alpha;
    ctx.strokeStyle = accent;
    ctx.lineWidth = 2;
    ctx.strokeRect(nx * c + 2, ny * c + 2, c - 3, c - 3);

    // segments are in cells relative to the token centre, which is the centre of the touched cell
    const [ox, oy] = this.px(this.start);
    const line = ([x0, y0, x1, y1]: Segment) => {
      ctx.beginPath();
      ctx.moveTo(ox + x0 * c, oy + y0 * c);
      ctx.lineTo(ox + x1 * c, oy + y1 * c);
      ctx.stroke();
    };
    const view = this.doorView();
    ctx.strokeStyle = css.getPropertyValue("--bmp-door").trim() || "#7b7bff";
    ctx.lineCap = "round";
    if (view.doorway) {
      // a moving door: the doorway it left, faint, and the door where it stands
      ctx.globalAlpha = 0.35 * alpha;
      ctx.lineWidth = Math.max(2, c / 14);
      ctx.setLineDash([c / 6, c / 8]);
      line(view.doorway);
    }
    ctx.globalAlpha = alpha;
    ctx.lineWidth = Math.max(3, c / 7);
    ctx.setLineDash(view.dashed ? [c / 6, c / 8] : []);
    view.segments.forEach(line);
    ctx.setLineDash([]);

    if (this.fan) return; // the fan's door ring stands for it, the cell keeps its gold marker
    const fx = this.fx;
    const age = fx ? performance.now() - fx.since : 0;
    const shake = fx?.deny && age < DENY_SHAKE_MS ? Math.sin(age / 22) * c * 0.12 * (1 - age / DENY_SHAKE_MS) : 0;
    const size = c * 0.8;
    const x = nx * c + (c - size) / 2 + shake;
    const y = ny * c + (c - size) / 2;
    ctx.globalAlpha = 0.8 * alpha;
    ctx.fillStyle = fx?.deny ? css.getPropertyValue("--bmp-bad").trim() || "#ff6b6b" : "#000";
    ctx.beginPath();
    ctx.roundRect(x, y, size, size, size / 8);
    ctx.fill();
    // a locked door shows closed, the phone never knows it is locked until it tries
    const icon = this.doorIcon(view.open);
    ctx.globalAlpha = (this.state === "door" ? 0.6 : 1) * alpha;
    if (icon) ctx.drawImage(icon, x + size * 0.1, y + size * 0.1, size * 0.8, size * 0.8);

    const text = fx?.text ?? view.label;
    if (text) this.drawLabel(text, nx, ny, alpha);
  }

  /**
   * How the hovered door looks now. A plain door: its line, dashed when open. A door a door extension moves: its
   * parts where they stand (while dragged: where the finger puts them), and the doorway they left.
   */
  private doorView(): { segments: Segment[]; doorway?: Segment; dashed: boolean; open: boolean; label?: string } {
    const door = this.hovered()!.door;
    const plain = { segments: [door.c], dashed: door.open, open: door.open };
    const found = this.motion();
    if (!found) return plain;
    const { ext, motion } = found;
    const dragging = this.state === "doorDrag" && this.dragAmount !== undefined;
    const amount = dragging ? this.dragAmount! : motion.amount;
    const open = dragging ? amount >= ext.closeBelow : door.open;
    try {
      const label = dragging ? ext.label(motion.config, amount) : undefined;
      if (!open) return { segments: [motion.c], dashed: false, open, label };
      return { segments: ext.leaf(motion.config, motion.c, amount), doorway: motion.c, dashed: false, open, label };
    } catch (e) {
      console.error(`${MODULE_ID} | door extension ${ext.id} could not draw the door`, e);
      return plain;
    }
  }
}

/** What an action on a token gave, from crafting's answer: the things received, or why not. */
function resultHtml(result: any): string {
  const text = (html: unknown) =>
    (new DOMParser().parseFromString(String(html ?? ""), "text/html").body.textContent ?? "").trim();
  const reasons: string[] = (result?.refused?.reasons ?? []).map(text).filter(Boolean);
  if (result?.refused)
    return `<p class="bmp-bad">${esc(t("actions.refused"))}</p>${reasons.map((r) => `<p>${esc(r)}</p>`).join("")}`;
  const crafting = result?.crafting;
  const notes = (crafting?.notes ?? [])
    .map(text)
    .filter(Boolean)
    .map((n: string) => `<p>${esc(n)}</p>`)
    .join("");
  if (crafting?.status === "failed") {
    const why = crafting.failure?.message ? `<p>${esc(text(crafting.failure.message))}</p>` : "";
    return `<p class="bmp-bad">${esc(t("actions.failed"))}</p>${why}${notes}`;
  }
  if (crafting?.status === "running") return `<p>${esc(t("actions.started"))}</p>${notes}`;
  const given = (crafting?.ledger ?? []).filter(
    (e: any) => e.op === "give" && e.state === "done" && e.kind !== "actor",
  );
  const items = given
    .map(
      (e: any) =>
        `<div>${e.img ? `<img class="bmp-avatar" src="${esc(e.img)}" alt="">` : '<i class="bmp-avatar fa-solid fa-coins"></i>'}<span>${e.qty > 1 ? `${e.qty} × ` : ""}${esc(e.name)}</span></div>`,
    )
    .join("");
  return items
    ? `<p class="bmp-good">${esc(t("actions.found"))}</p><div class="bmp-loot">${items}</div>${notes}`
    : `<p>${esc(t("actions.nothing"))}</p>${notes}`;
}

/** The user colour as CSS: a Color object (v12+), a hex string or a number, depending on the Foundry version. */
function userColor(): string | undefined {
  const c = game.user?.color;
  if (c === undefined || c === null || c === "") return undefined;
  if (typeof c === "string") return c;
  if (typeof c.css === "string") return c.css;
  const n = Number(c);
  return Number.isFinite(n) ? `#${n.toString(16).padStart(6, "0")}` : undefined;
}

const currentSeat = (): Seat => getAssignments()[game.user.id]?.seat ?? "bottom";

const sameCell = (a: Cell, b: Cell) => a[0] === b[0] && a[1] === b[1];

// Exposed for tests / console poking only.
export { sanitizePath };
