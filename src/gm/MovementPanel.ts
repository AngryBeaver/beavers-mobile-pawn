import {
  entryOf,
  toggledState,
  withEntries,
  type MoveBudgets,
  type MoveEntry,
  type MoveState,
} from "../core/movement.js";
import { MODULE_ID, SOCKET_NAME, type PawnMessage } from "../core/protocol.js";
import {
  getAssignments,
  getMoveBudgets,
  getMoveLimit,
  getMoveMode,
  getSetting,
  HOOK_ASSIGNMENTS,
  HOOK_MOVEMENT,
  phoneActorIds,
  S,
} from "../settings.js";

const tr = (key: string) => game.i18n.localize(`beaversMobilePawn.movement.${key}`);
const esc = (s: unknown) =>
  String(s ?? "").replace(
    /[&<>"']/g,
    (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]!,
  );

/** The characters players can walk from a mobile: what every non-GM user, except table screens, may pick. */
function trackedActors(): any[] {
  const ids = new Set<string>();
  const assignments = getAssignments();
  for (const user of game.users) {
    const role = assignments[user.id]?.role;
    if (user.isGM || role === "table" || role === "off") continue;
    for (const id of phoneActorIds(user)) ids.add(id);
  }
  return [...ids]
    .map((id) => game.actors.get(id))
    .filter(Boolean)
    .sort((a, b) => a.name.localeCompare(b.name));
}

// Several moves can arrive at once, and a world setting only changes after the server answered: chain the writes,
// so each one starts from what the one before wrote.
let writes: Promise<unknown> = Promise.resolve();
function changeBudgets(actorIds: string[], change: (entry: MoveEntry) => Partial<MoveEntry>) {
  writes = writes
    .then(() => {
      const next: MoveBudgets = withEntries(getMoveBudgets(), actorIds, getMoveLimit(), change);
      return game.settings.set(MODULE_ID, S.MOVE_BUDGETS, next);
    })
    .catch((e) => console.error(`${MODULE_ID} | could not save the movement budgets`, e));
}

/**
 * GM only, strict movement mode only. One row per character: cells walked since the last reset, its limit, and
 * buttons to freeze it (no moves) or free it (no limit). Above, the same for everyone plus a reset of the counters.
 * It can be moved and minimised but not closed, it goes away when the GM switches back to free movement.
 */
export class MovementPanel extends foundry.applications.api.ApplicationV2 {
  static DEFAULT_OPTIONS = {
    id: "bmp-movement",
    classes: ["bmp-movement"],
    window: { title: "beaversMobilePawn.movement.title", icon: "fa-solid fa-shoe-prints", minimizable: true },
    position: { width: 380, height: "auto", top: 80, left: 120 },
    actions: {
      freeze: MovementPanel.onState,
      free: MovementPanel.onState,
      reset: MovementPanel.onReset,
    },
  };

  private dirty = false;

  async _renderHTML(_context: unknown, _options: unknown): Promise<string> {
    const actors = trackedActors();
    const budgets = getMoveBudgets();
    const limit = getMoveLimit();
    const entries = actors.map((a) => entryOf(budgets, a.id, limit));
    const allIn = (state: MoveState) => entries.length > 0 && entries.every((e) => e.state === state);
    const toggle = (action: string, icon: string, active: boolean, actorId?: string) =>
      `<button type="button" class="bmp-move-${action} ${active ? "active" : ""}" data-action="${action}"
        ${actorId ? `data-actor="${actorId}"` : ""} title="${esc(tr(actorId ? action : `${action}All`))}"
        aria-pressed="${active}"><i class="fa-solid ${icon}"></i>${actorId ? "" : ` ${esc(tr(`${action}All`))}`}</button>`;

    const rows = actors.map((a, i) => {
      const e = entries[i];
      const over = e.state === "limited" && e.used >= e.limit;
      return `<tr data-actor="${a.id}" class="bmp-move-${e.state} ${over ? "bmp-move-spent" : ""}">
        <td class="bmp-move-name"><img src="${esc(a.img)}" alt=""><span>${esc(a.name)}</span></td>
        <td class="bmp-move-used">${e.used}</td>
        <td><input type="number" class="bmp-move-limit" min="0" step="1" value="${e.limit}"
          aria-label="${esc(tr("limit"))}"></td>
        <td class="bmp-move-buttons">
          ${toggle("freeze", "fa-snowflake", e.state === "frozen", a.id)}
          ${toggle("free", "fa-infinity", e.state === "free", a.id)}
        </td>
      </tr>`;
    });

    return `
      <div class="bmp-move-global">
        ${toggle("freeze", "fa-snowflake", allIn("frozen"))}
        ${toggle("free", "fa-infinity", allIn("free"))}
        <button type="button" data-action="reset" title="${esc(tr("resetAll"))}">
          <i class="fa-solid fa-rotate-left"></i> ${esc(tr("resetAll"))}</button>
      </div>
      ${
        rows.length
          ? `<table class="bmp-move-table">
              <thead><tr><th>${esc(tr("character"))}</th><th>${esc(tr("used"))}</th><th>${esc(tr("limit"))}</th><th></th></tr></thead>
              <tbody>${rows.join("")}</tbody>
            </table>`
          : `<p class="bmp-none">${esc(tr("none"))}</p>`
      }`;
  }

  _replaceHTML(result: string, content: HTMLElement, _options: unknown) {
    content.innerHTML = result;
    for (const input of Array.from(content.querySelectorAll<HTMLInputElement>("input.bmp-move-limit"))) {
      input.addEventListener("change", () => {
        const actorId = input.closest<HTMLElement>("tr[data-actor]")!.dataset.actor!;
        const limit = Math.max(0, Math.floor(Number(input.value)));
        if (Number.isFinite(limit)) changeBudgets([actorId], () => ({ limit }));
      });
    }
  }

  _onFirstRender(context: unknown, options: unknown) {
    super._onFirstRender?.(context, options);
    // A render while the GM types a limit would throw the typing away: wait until the field is left.
    this.element.addEventListener("focusout", () => {
      if (this.dirty) setTimeout(() => this.refresh());
    });
  }

  /** Render again, unless the GM is typing in a limit field right now. */
  refresh() {
    if (!this.rendered) return;
    const typing = document.activeElement instanceof HTMLInputElement && this.element.contains(document.activeElement);
    this.dirty = typing;
    if (!typing) void this.render();
  }

  /** Only switching to free movement closes the panel. */
  async close(options: any = {}) {
    if (!options.force) return this;
    return super.close(options);
  }

  /** Freeze/free one character (data-actor) or everyone; pressing it again goes back to the limit. */
  static onState(this: MovementPanel, _event: Event, target: HTMLElement) {
    const state: MoveState = target.dataset.action === "freeze" ? "frozen" : "free";
    const single = target.dataset.actor;
    const ids = single ? [single] : trackedActors().map((a) => a.id);
    const budgets = getMoveBudgets();
    const next = toggledState(
      ids.map((id) => entryOf(budgets, id, getMoveLimit()).state),
      state,
    );
    changeBudgets(ids, () => ({ state: next }));
  }

  static onReset(this: MovementPanel) {
    changeBudgets(
      trackedActors().map((a) => a.id),
      () => ({ used: 0 }),
    );
  }
}

/**
 * On GM clients: shows the panel while the movement mode is strict, and (on one GM only, the active one) counts the
 * cells the mobiles report after each move.
 */
export function startMovementControl() {
  let panel: MovementPanel | undefined;
  const update = () => {
    if (getMoveMode() === "strict") {
      if (!panel) {
        panel = new MovementPanel();
        void panel.render({ force: true });
      } else panel.refresh();
    } else if (panel) {
      void panel.close({ force: true });
      panel = undefined;
    }
  };
  const refresh = foundry.utils.debounce(update, 100);
  Hooks.on(HOOK_MOVEMENT, update);
  Hooks.on(HOOK_ASSIGNMENTS, refresh);
  for (const hook of ["createActor", "updateActor", "deleteActor", "updateUser"]) Hooks.on(hook, refresh);
  update();

  game.socket.on(SOCKET_NAME, (msg: PawnMessage) => {
    if (msg.type !== "clear" || !msg.moved || getMoveMode() !== "strict") return;
    if (game.users.activeGM?.id !== game.user.id) return;
    const steps = msg.steps;
    if (typeof msg.actorId !== "string" || !game.actors.get(msg.actorId)) return;
    if (!Number.isInteger(steps) || steps! <= 0 || steps! > getSetting<number>(S.MAX_STEPS)) return;
    changeBudgets([msg.actorId], (e) => ({ used: e.used + steps! }));
  });
}
