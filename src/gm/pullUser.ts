/**
 * GM only. Foundry's scene bar has "Pull Everyone" on a scene or level; this adds "Pull <user>" for each single user
 * next to it, e.g. to send one table screen to another scene or level without moving the players along.
 */
export function registerPullUser() {
  let items: any[] | undefined;

  const entry = (user: any) => ({
    label: game.i18n.format("beaversMobilePawn.pull", { name: user.name }),
    icon: "fa-solid fa-diamond-turn-right",
    visible: (li: HTMLElement) => {
      const u = game.users.get(user.id);
      const { sceneId, levelId } = li.dataset;
      if (!u?.active || u.isSelf || !sceneId || !game.user.isGM) return false;
      return u.viewedScene !== sceneId || (!!levelId && u.viewedLevel !== levelId);
    },
    onClick: (_event: Event, li: HTMLElement) => {
      const { sceneId, levelId } = li.dataset;
      game.scenes.get(sceneId)?.pullUsers([user.id], { level: levelId });
    },
  });

  // Called once, when the scene bar renders for the first time; the menu keeps using this array.
  Hooks.on("getSceneContextOptions", (app: any, menuItems: any[]) => {
    if (app !== ui.nav) return;
    items = menuItems;
    const pullAll = menuItems.findIndex((i) => i.label === "SCENE.PullEveryone");
    const users = [...game.users].sort((a: any, b: any) => a.name.localeCompare(b.name));
    menuItems.splice(pullAll < 0 ? menuItems.length : pullAll + 1, 0, ...users.map(entry));
  });
  Hooks.on("createUser", (user: any) => {
    if (!items) return;
    const pullAll = items.findIndex((i) => i.label === "SCENE.PullEveryone");
    items.splice(pullAll < 0 ? items.length : pullAll + 1, 0, entry(user));
  });
}
