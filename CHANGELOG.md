# Changelog

## 1.7.1
- the party's stash lost what other modules mark on its items (the socket rings of Beaver's Imbued Gear and their
  list in the item's card, its magical trophy mark, the crafted icon of Beaver's Crafting): with Beaver's Party Stash
  1.2.0 or newer the panel shows the stash's own sheet, in its narrow layout, where those modules mark the rows as on
  a character's sheet. Read-only as the character's sheet: no Take, no shares, no dropping; a tap on an item shows its
  card, on a container what is in it. With an older Party Stash the panel stays as it was
- the code that only works for one game system is in a directory of that system (src/systems/dnd5e: the hit points,
  temporary hit points and hit dice bars, the item card of a row, which container an item is in); other systems get a
  generic one. Nothing changes in play

## 1.7.0
### Waiting for a body's action (with Beaver's Crafting)
<img src="media/phone-wait.png" width="160">

- a tap on an action (Search the Body, Skin, …) shows at once what is being done on which body, with the body's
  picture and a spinner, and the mobile buzzes shortly. Before, nothing showed until the result came
- part of it runs on the Gamemaster's Foundry: after 10 seconds the waiting screen asks whether the Gamemaster is
  logged in
- a tap beside the waiting screen no longer closes it, and nothing else opens over it until the result is there; an
  error shows in its place

## 1.6.2
- an item's card went away when a finger scrolled in it (a long card), and the next tap on the same item then did
  nothing: scrolling in the card keeps it, and a tap on an item whose card is gone shows it again

## 1.6.1
- a tap on a body next to you (its gold ring) opened its list and closed it at once: the phone's click after the
  touch landed on the list's backdrop. The list now stays

## 1.6.0
### The party's stash on the mobile (with Beaver's Party Stash)
<img src="media/phone-stash.png" width="160"> <img src="media/phone-container.png" width="160">

- a tap on the **Party Stash** item every member carries opens the stash in a panel from the bottom, as on the
  desktop: its coins (the largest first), its items and its last moves ("Akra put in 3× Wolf Pelt"). Only while the
  player may see the stash (its members own it). The panel scrolls on its own and follows the stash: what is put in or
  taken out shows at once, where it was scrolled
- read-only, as the sheet: a tap on an item shows its card, as on the sheet
- **what is in a container**: a tap on a container (a backpack, a chest, a pouch) opens what is in it in the same
  panel, on the character sheet and in the stash alike. A container in it opens in its place, the path above
  ("Backpack › Pouch"), the arrow goes back; a tap beside the panel closes it. A container shows how many things it holds

## 1.5.0
### Hit points and hit dice from the mobile (dnd5e)
<img src="media/phone-hp.png" width="160">

- double-tap the hit points bar, keep the finger down on the second tap and slide sideways: right adds, left
  subtracts, one point per step. A bubble above the bar shows what it will be, the bar and its numbers follow; let go
  to keep it, back to 0 or a cancelled touch changes nothing
- taking hit points takes the temporary ones first (as dnd5e's damage), never below 0: "−7 → 7 / 9 (temp −5)";
  adding heals up to the maximum and leaves the temporary ones alone
- the same on the temporary hit points field sets them
- the same on the hit dice spends or regains them, the largest die first (several classes): only the count, nothing
  is rolled, the dice stay at the table
- the mobile saves it itself (the player owns the character), the table screen is not needed. A single tap still shows
  the info; a sheet scroll can no longer start on these bars

## 1.4.0
### Several things on one cell
<img src="media/phone-fan.png" width="160">

- a cell next to your character with more than one thing (two bodies, a body lying in a doorway): sliding onto it
  while turning opens a fan right away, one ring per thing on an arc beyond the cell, the door first with Foundry's
  door icon, the bodies with their pictures. Slide onto one (it grows, its name shows) and release. Before, a door in
  that direction hid the bodies there, and several bodies shared one list
- a body gives its own list; the door works as if it were alone: tap to open or close it, press and slide to open it
  just a crack
- released on the cell itself the fan stays open: tap a ring. Back on your own cell or
  onto another neighbour closes it and turning goes on
- near the edge of the mobile the fan swings round, in a corner it widens; more than five go on a second arc

### Only the cell under your finger
- pressing your cell no longer shows a gold ring on every body around you: like doors, a body shows only while your
  finger is on its cell. The map is on the table, that is where to look

### Pictures
- the result after searching a body shows a find with its picture (a Lucky Charm)

## 1.3.0
### Tap for info on the sheet
<img src="media/phone-tip.png" width="160">

- a tap on something on the sheet shows its info (its tooltip) and keeps it open: docked as a card above the tabs,
  scrolling inside when long, sliding in and out. Before, the info showed only while the finger was held down. The
  tap still does nothing else: no item is used, nothing changes
- only one at a time: a tap on another element shows that one; a tap on the same element, on the card or anywhere
  else closes it, so do scrolling the sheet, another tab of the sheet, the Move page and another character: it never
  shows over something else. When the sheet draws itself again (something changed), the card closes
- a tap anywhere on an item's row shows the item's card (dnd5e: its full card, without the computer's
  "Middle-click to lock"), laid out for the phone: one head row with name and kind on the left, money and weight on the
  right; below it the picture with the description next to it, starting level with the picture and flowing under it
  when long; the badges below the picture. A small part with its own tooltip (Equipped, a socket) shows that. An item
  without a card gets one from its picture, name and description
- with Beaver's Imbued Gear the card lists the item's sockets, each short: "Might Essence IV (Attack rolls with this
  weapon +2)" or "Empty" (tier and worth show on the ring)
- a tapped row low on the screen is scrolled up, so the card does not cover it

### Character choice
- the list of your characters drops down over the whole top of the mobile

## 1.2.0
### Bodies and other tokens next to your character (with Beaver's Crafting 5.5.1)
<img src="media/phone-marker.png" width="160"> <img src="media/phone-list.png" width="160">
<img src="media/phone-pick.png" width="160"> <img src="media/phone-result.png" width="160">

- while turning, every cell next to yours with a token your character can do something on (token context recipes,
  e.g. Search the Body, Skin or Take Trophies of Beaver's Looting) gets a gold ring with the token's picture; sliding
  onto it shows its name
- release there, then tap it: a list of what you can do, each with the check it rolls, a bolt when it starts from the
  mobile. Recipes that need the crafting window (not *at once*, something to choose or missing) are greyed out
- a check to choose (Survival or Medicine): one button per check first, the picked one is rolled
- Foundry rolls the checks: the game system's roll dialog (dnd5e: advantage, normal, disadvantage) shows on the
  mobile. Afterwards the mobile shows what was found, or that it did not work; crafting posts its card to the chat
- a door in the same direction comes first
- the table screen asks Beaver's Crafting what the character can do. It needs **Observer** permission on the player
  characters (it needs it anyway to show what their tokens see); without it the mobile says so. Without Beaver's
  Crafting nothing changes
- module.json recommends Beaver's Crafting (5.5.1), Beaver's Looting and Beaver's Solid Doors

### Pictures
- the README shows the mobile and the table screen: the character choice, the sheet, a path, a door of Beaver's
  Solid Doors peeked open, looting a body; the same pictures are on the Foundry package page (module.json `media`)
- `pnpm readme:foundry`: the README as HTML for the description on foundryvtt.com, copied to the clipboard

### Fixes
- the character choice: tall character pictures stuck out of their rows (Foundry's button height), the rows fit them
  now

## 1.1.0
- **Movement mode** (GM, Module Settings): *Free* as before, or *Strict*: every character has a number of cells it may
  walk (default limit in the settings, each cell, diagonal too, counts as one). The GM gets a movement panel: per
  character the cells moved, its limit (editable), **freeze** and **free** (no limit); on top *Freeze all*,
  *Free all* and *Reset*. A path longer than what is left is cut, the mobile says so
- **Several table screens**: only one answers a mobile, the one that shows the scene and level the character's token
  is on (then the player's scene, then what the GM looks at)
- **Pull a single user** (GM): the scene bar's menu has "Pull <user>" next to "Pull Everyone", e.g. to send one
  table screen to another scene or level without moving the players
- only the GM decides who is a mobile, a table screen or a normal client; the **X** on the mobile leaves mobile mode
  until the next reload, a *Mobile mode* button in the normal UI goes back

## 1.0.1
- release workflow, README

## 1.0.0
- the character sheet on the mobile (read-only), the grid page to walk the token: double-tap your cell, keep the
  finger down and draw the path; the table screen draws it in your user colour with the distance, cut at walls; tap
  the destination to walk there
- turn the token by pressing and sliding away from your cell
- doors next to your character: open and close them from the mobile; with Beaver's Solid Doors press a door and slide
  to open it just as far as you like
- seats: up on the mobile means away from the player, wherever they sit at the table
- roles and characters per user (GM): mobile, table screen or normal Foundry, and which characters a mobile can pick
- a paused game stops movement and doors from the mobile, turning still works
