/** dnd5e: an item in a container names it (system.container: the container's id). */
import type { ItemLike } from "../../core/containers.js";

export const containerIdOf = (item: ItemLike): string | undefined => item.system?.container ?? undefined;
