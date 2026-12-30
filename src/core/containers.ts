/**
 * Containers on the mobile: what is in a container, and which items of an actor are in none. Without Foundry, so it is
 * tested on its own (test/containers.test.ts).
 * - dnd5e: an item in a container names it (system.container: the container's id); a container is of type "container"
 * - pf2e and others: a container has its items itself (contents, a collection)
 */

export interface ItemLike {
  id: string;
  type?: string;
  system?: { container?: string | null; contents?: unknown } & Record<string, unknown>;
  contents?: unknown;
}

const CONTAINER_TYPES = new Set(["container", "backpack"]);

/** a collection or an array (not a string): its items */
function listOf(value: unknown): ItemLike[] | undefined {
  if (!value || typeof value === "string") return undefined;
  if (Array.isArray(value)) return value as ItemLike[];
  if (typeof (value as any)[Symbol.iterator] === "function") return Array.from(value as Iterable<ItemLike>);
  return undefined;
}

/** is it a container (one that holds items: a backpack, a bag, a chest) */
export function isContainer(item: ItemLike | undefined): boolean {
  if (!item) return false;
  return CONTAINER_TYPES.has(String(item.type ?? ""));
}

/** the items directly in a container; items: all items of its actor */
export function contentsOf(container: ItemLike, items: ItemLike[]): ItemLike[] {
  const named = items.filter((i) => i.id !== container.id && i.system?.container === container.id);
  if (named.length) return named;
  return listOf(container.system?.contents) ?? listOf(container.contents) ?? [];
}

/** the items of an actor that are in none of its containers */
export function topLevel(items: ItemLike[]): ItemLike[] {
  const ids = new Set(items.map((i) => i.id));
  const inside = new Set<string>();
  for (const c of items.filter((i) => isContainer(i))) {
    for (const i of listOf(c.system?.contents) ?? listOf(c.contents) ?? []) inside.add(i.id);
  }
  return items.filter((i) => !(i.system?.container && ids.has(i.system.container)) && !inside.has(i.id));
}
