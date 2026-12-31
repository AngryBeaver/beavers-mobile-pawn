import { describe, expect, it } from "vitest";
import { contentsOf, isContainer, topLevel, type ItemLike } from "../src/core/containers";
import { containerIdOf } from "../src/systems/dnd5e/containers";

const item = (id: string, type = "loot", container?: string): ItemLike => ({ id, type, system: { container } });

describe("isContainer", () => {
  it("dnd5e containers and pf2e backpacks, nothing else", () => {
    expect(isContainer(item("a", "container"))).toBe(true);
    expect(isContainer(item("a", "backpack"))).toBe(true);
    expect(isContainer(item("a", "weapon"))).toBe(false);
    expect(isContainer(undefined)).toBe(false);
  });
});

describe("contentsOf", () => {
  it("dnd5e: the items that name the container", () => {
    const bag = item("bag", "container");
    const items = [
      bag,
      item("rope", "loot", "bag"),
      item("pouch", "container", "bag"),
      item("gem", "loot", "pouch"),
      item("sword", "weapon"),
    ];
    expect(contentsOf(bag, items, containerIdOf).map((i) => i.id)).toEqual(["rope", "pouch"]);
    expect(contentsOf(items[2], items, containerIdOf).map((i) => i.id)).toEqual(["gem"]);
  });
  it("a container that holds its items itself (a collection: iterable)", () => {
    const gem = item("gem");
    const bag: ItemLike = { id: "bag", type: "backpack", contents: new Map([["gem", gem]]).values() };
    expect(contentsOf(bag, [bag, gem]).map((i) => i.id)).toEqual(["gem"]);
  });
  it("a system that keeps no link on the item: a named container is not followed", () => {
    const bag = item("bag", "container");
    expect(contentsOf(bag, [bag, item("rope", "loot", "bag")])).toEqual([]);
  });
  it("an empty container", () => {
    expect(contentsOf(item("bag", "container"), [])).toEqual([]);
  });
});

describe("topLevel", () => {
  it("leaves out what is in a container of the actor", () => {
    const items = [
      item("bag", "container"),
      item("rope", "loot", "bag"),
      item("sword", "weapon"),
      item("lost", "loot", "gone"),
    ];
    // "lost" names a container the actor does not have: it shows
    expect(topLevel(items, containerIdOf).map((i) => i.id)).toEqual(["bag", "sword", "lost"]);
  });
  it("leaves out the items a container holds itself", () => {
    const gem = item("gem");
    const bag: ItemLike = { id: "bag", type: "backpack", contents: [gem] };
    expect(topLevel([bag, gem]).map((i) => i.id)).toEqual(["bag"]);
  });
});
