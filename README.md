# Beaver's Mobile Pawn
![Foundry Core Compatible Version](https://img.shields.io/endpoint?url=https%3A%2F%2Ffoundryshields.com%2Fversion%3Fstyle%3Dflat%26url%3Dhttps%3A%2F%2Fgithub.com%2FAngryBeaver%2Fbeavers-mobile-pawn%2Freleases%2Flatest%2Fdownload%2Fmodule.json)
![Foundry System](https://img.shields.io/endpoint?url=https%3A%2F%2Ffoundryshields.com%2Fsystem%3FnameType%3Draw%26showVersion%3D1%26style%3Dflat%26url%3Dhttps%3A%2F%2Fgithub.com%2FAngryBeaver%2Fbeavers-mobile-pawn%2Freleases%2Flatest%2Fdownload%2Fmodule.json)
![Download Count](https://img.shields.io/github/downloads/AngryBeaver/beavers-mobile-pawn/total)
![Lint & Test](https://github.com/AngryBeaver/beavers-mobile-pawn/actions/workflows/lint.yml/badge.svg)

For **in-person game nights**: play old-school D&D around one table, with a few upgrades over pen and paper.

- Your **character sheet** is on your mobile device instead of on paper. A tablet works best: most game systems'
  sheets are too wide for a phone screen use a tablet or see [Beaver's Mobile](https://github.com/AngryBeaver/beavers-mobile)
- Instead of miniatures and map tiles there is a **screen on the table** (a TV laid flat, or a monitor) showing the
  map in Foundry VTT.
- Your mobile device is the **gamepad for your character**: walk it, turn it, open doors, search and loot the bodies
  next to it.

Everything else stays at the table on purpose: you roll real dice, the GM runs initiative, and you talk to each other
instead of clicking buttons. The module only replaces the parts of paper and map.

## Example
### Display of the app tab characktersheet on a tablet:
https://github.com/user-attachments/assets/69368796-1dac-4ca5-a993-665a99b16b50
### Moving the token on the table screen:
https://github.com/user-attachments/assets/3611a07c-2626-4301-a81a-7a68d406cc00
### Your character on the mobile (the Starter Heroes of the dnd5e SRD, the sheet of Beaver's Mobile):

| Choose your character | Its sheet, read-only | Tap an item: its card, here with the sockets of Beaver's Imbued Gear | Double-tap the hit points and slide: 7 damage, the temporary ones first |
|---|---|---|---|
| <img src="media/phone-characters.png" width="200"> | <img src="media/phone-sheet.png" width="200"> | <img src="media/phone-tip.png" width="200"> | <img src="media/phone-hp.png" width="200"> |

### A path, on the mobile and on the table screen:

| Draw the path on the mobile | The table screen shows it, with the distance |
|---|---|
| <img src="media/phone-path.png" width="200"> | <img src="media/table-path.png" width="400"> |

### A double door, peeked open (with Beaver's Solid Doors):

| Slide toward the door: it shows where it stands | Press it and slide: open it just a crack, 25° to peek | The table screen: through the gap only a slice of the next room |
|---|---|---|
| <img src="media/phone-door.png" width="200"> | <img src="media/phone-door-drag.png" width="200"> | <img src="media/table-door.png" width="320"> |

### Looting a body from the mobile (with Beaver's Crafting and Beaver's Looting):

| Press your cell, slide onto a body next to you: its gold ring | Release on one, tap it: what you can do | A check to choose: one button each | The game system's roll dialog | What was found |
|---|---|---|---|---|
| <img src="media/phone-marker.png" width="160"> | <img src="media/phone-list.png" width="160"> | <img src="media/phone-pick.png" width="160"> | <img src="media/phone-roll.png" width="160"> | <img src="media/phone-result.png" width="160"> |

| Several things on one cell (an open door, a Guard, a Cultist): a fan, slide onto one | While it runs: what, on which body; after 10 s it asks about the Gamemaster |
|---|---|
| <img src="media/phone-fan.png" width="160"> | <img src="media/phone-wait.png" width="160"> |

### The party's stash on the mobile (with Beaver's Party Stash):

| Tap the Party Stash item: coins, items, last moves | A tap on a container: what is in it (in the stash too) |
|---|---|
| <img src="media/phone-stash.png" width="160"> | <img src="media/phone-container.png" width="160"> |

## How it works

- **Mobile device**: you only see your character sheet (read-only, but for the hit points, see below). **Tap** something on it to see its info (its
  tooltip): an item's card shows docked above the tabs, nothing is used or changed. Only one at a time; tap it again,
  the card or anywhere else to close it, scrolling or another tab closes it too. A tap anywhere on an item's row shows the item's card; an item without one gets
  a card from its picture, name and description. With [Beaver's Imbued Gear](https://github.com/AngryBeaver/beavers-imbued-gear)
  the card also lists the item's sockets.
- **Hit points and hit dice** (dnd5e): the only things you change on the sheet. Double-tap the bar and keep your
  finger down on the second tap, then slide sideways: right adds, left subtracts, one point per step. A bubble shows
  what it will be, e.g. *−7 → 7 / 9 (temp −5)*; let go to keep it, slide back to 0 to change nothing. Taking hit
  points takes the temporary ones first, adding heals up to the maximum. The same on the temporary hit points field
  sets them, and on the hit dice spends or regains them (the largest die first): only the count, nothing is rolled,
  your dice stay at the table. A sheet scroll cannot start on these bars.
- **Containers**: a tap on a container (a backpack, a pouch) shows what is in it, in a panel from the bottom. A
  container in it opens in its place, the arrow goes back; a tap beside the panel closes it. The panel scrolls on its
  own.
- **Stash** (with [Beaver's Party Stash](https://github.com/AngryBeaver/beavers-party-stash) 1.1.0 or newer): a tap on
  the *Party Stash* item every member carries opens the party's stash in the same panel, read-only: its coins, its
  items (a tap shows an item's card, a container what is in it) and its last moves. It follows the stash while it is
  open. Only while you may see the stash (its members own it). With Party Stash 1.2.0 or newer it is the stash's own
  sheet, in its narrow layout, with what other modules mark on its items (the sockets of Beaver's Imbued Gear, the
  crafted icon of Beaver's Crafting); Take, the shares and dropping are not there.
- **Move**: swipe sideways to a grid. Double-tap the grid where your character is and keep your finger down on the
  second tap, then drag: you see the path you draw.
- **Table screen**: a second Foundry login on the shared display shows the map and highlights the path your
  character would walk, in your user colour, with the distance.
- **Walls**: if the path would go through a wall it is cut at the wall, on the table *and* on your mobile.
- **Release** the finger, then tap the **destination** to walk the token there, or double-tap anywhere else to cancel.
- **Seat**: the GM sets per player which edge of the table screen they sit at (Module Settings, Roles and
  characters). Up on the mobile always means away from the player, so the path and turning match their view.
- **Turn**: press once and slide the finger away from the cell. An arrow shows the direction and the token turns
  toward the finger while you slide. No path is drawn.
- **Doors**: while turning, slide onto a cell next to yours. If a door is the nearest wall on the way to that cell,
  its line is drawn where it really is and Foundry's door icon shows in that cell. Plain walls are not shown.
  Release there, then tap the door to open or close it. Tap anywhere else to drop it. A locked door looks closed, it
  only shakes and says *Locked* when you try it. Secret doors count as plain walls.
- **Doors that move** (with [Beaver's Solid Doors](https://github.com/AngryBeaver/beavers-solid-doors)): the mobile
  shows the door where it stands. Tap opens it all the way or closes it; press the door and slide to open it just as
  far as you like, the door follows your finger and shows the angle (or percent for sliding doors). Slide it back to
  almost closed to close it.
- **Bodies and other tokens next to you** (with [Beaver's Crafting](https://github.com/AngryBeaver/beavers-crafting)
  5.5.1, e.g. the recipes of [Beaver's Looting](https://github.com/AngryBeaver/beavers-looting)): while turning, slide
  onto a cell next to yours: if a token there is one your character can do something on, it shows as a gold ring with
  its picture and name. Like doors, only the cell under your finger shows anything: keep your eyes on the table, the
  map is there. Release, then tap it: a list of what you can do, e.g. *Search the Body*, *Skin*,
  *Take Trophies*, each with the check it rolls. Tap one and it starts. Where you choose the check (*Survival* or
  *Medicine*), one button per check comes first. These checks are rolled by Foundry, not with real dice: the game
  system's roll dialog shows on the mobile if it has one. While it runs, the mobile shows what is being done on which
  body, with a spinner; part of it runs on the Gamemaster's Foundry, so after 10 seconds it asks whether the
  Gamemaster is logged in. Afterwards the mobile shows what was found, and crafting
  posts its card to the chat as always. Recipes that need the crafting window (not *at once*, or something to choose
  or missing) are listed greyed out.
- **Several things on one cell** (two bodies, a body in a doorway): sliding onto the cell opens a fan right away,
  one ring per thing on an arc beyond the cell, the door first.
  Slide onto one (its name shows) and release: a body gives its list, the door works as if it were alone (tap to
  open or close, press and slide to open it a crack). Released on the cell itself, the fan stays: tap a ring. Back
  on your own cell or onto another neighbour closes it.

- **Movement mode** (GM, Module Settings): *Free* is the normal behaviour, players walk as far as they like.
  *Strict* gives every character a number of cells it may walk (default limit in the settings), each cell, diagonal
  too, counts as one. The GM gets a movement panel that can be moved and minimised but not closed: per character the
  cells moved, its limit (editable), a **freeze** button (cannot move) and a **free** button (no limit). On top,
  *Freeze all*, *Free all* and *Reset* (sets every counter back to 0). Pressing an active freeze/free again goes back
  to the limit. A path longer than what is left is cut, the mobile says so. Counting needs a GM to be logged in.

- **Several table screens**: only one answers a mobile. It is a table that shows the scene *and level* the
  character's token is on (its elevation does not matter, a character flying above the floor of that level counts).
  If several do, the one on the player's scene wins (a mobile has no map, so that is the active scene), then the
  one showing what the GM is looking at. If none does, one of them answers with the error.

The mobile never loads the map. It only knows a grid of relative cells, the table screen (which has the walls)
does the collision check and answers. Everything runs through Foundry's own socket, there is nothing to host. 

The idea originates based on the game sunderfolk

## Setup

1. Install the module and enable it in your world.
2. **Assign roles** (GM): *Game Settings -> Module Settings -> Roles and characters*. Per user pick a role:
   **Mobile**, **Table screen**, **Normal Foundry** or **Auto** (players' phones become mobiles; give tablets the
   *Mobile* role), and which characters that user can use on the mobile. Empty means every character the user owns.
   Only owned characters can be moved, so grant ownership in the actor's permissions.
3. **Table screen**: give the user you log in with on the shared display the role *Table screen* and have the scene
   you play on displayed there. Give that user **Observer** permission on the player characters: it needs it to show
   what their tokens see, and to ask Beaver's Crafting what a character can do on the tokens next to it. Without it
   the mobile says so when the character stands next to a token.
4. **Mobiles**: the first time, the module switches Foundry's client setting "Disable Canvas" on and reloads once.
   Every mobile user needs a character and a token of it on the scene.

On the mobile the header shows the character you are playing. Tap it to switch between your characters, sheet and
grid always follow the chosen one. The **X** top left leaves mobile mode until the next reload; a small
*Mobile mode* button in the normal UI takes you back.

Foundry's "Disable Canvas" setting is shared by every world in a browser. Mobile mode switches it on while the
mobile page is open and switches it off again when the page closes or reloads (so a mobile page reloads twice). If a
browser was killed before it could clean up, the next load in a world with this module gives the canvas back. Worlds
without this module cannot do that, so untick *Disable Canvas* there by hand.

Only the GM decides who is a mobile, a table screen or a normal client (Roles and characters). Players cannot
override it on their device.

## Limitations (v0.1)

- Square grids only. Hex and gridless scenes answer with an error.
- Wall check is centre point to centre point per step. Large tokens can be blocked less strictly than in the
  normal drag ruler.
- Distance is `cells x scene distance`, game-system diagonal rules and terrain cost are not applied.
- The sheet is Foundry's own sheet rendered read-only through CSS. How well a system's sheet lays out on a mobile
  viewport depends on the system. For dnd5e, [Beaver's Mobile](https://github.com/AngryBeaver/beavers-mobile)
  (recommended, optional) adds a character sheet laid out for a phone's width; Mobile Pawn shows it like any other.
- The mobile commits the move itself, so the player needs owner permission of the token (the normal case).
  No GM approval step.
- Verified against the Foundry v14.363 client source. v13 has fallbacks (`update` instead of `TokenDocument#move`)
  but is untested.

## Development

```
pnpm install
pnpm test          # path logic unit tests
pnpm typecheck
pnpm devwatch      # builds into devDir from package.json
pnpm release       # zip in package/
```
