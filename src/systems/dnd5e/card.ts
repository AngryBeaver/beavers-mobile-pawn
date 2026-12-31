/** dnd5e: an item's full card is a tooltip it loads itself from the item's uuid (as on its sheets). */
import { isContainer } from "../../core/containers.js";

const esc = (s: unknown) =>
  String(s ?? "").replace(
    /[&<>"']/g,
    (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]!,
  );

/** the data-tooltip-html of a row that shows the item's card; a container opens instead */
export function itemCardTooltip(item: any): string | undefined {
  if (!item?.uuid || isContainer(item)) return undefined;
  return `<section class="loading" data-uuid="${esc(item.uuid)}"><i class="fas fa-spinner fa-spin-pulse"></i></section>`;
}
