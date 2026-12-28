# [Grainserver] Argon Bar Size

A Foundry VTT v14 module that makes the compact bar of [Argon - Combat HUD](https://github.com/theripper93/enhancedcombathud)
bigger and, in dnd5e, fills in what that bar leaves out. The GM-facing guide is [GUIDE.md](GUIDE.md).

## Install

Manifest URL:

```
https://github.com/graindotpy/foundry-argon-size/releases/latest/download/module.json
```

Foundry v14 only (verified 14.371). Needs Argon - Combat HUD 6.0.9 or later and its module for your game system; tested
with dnd5e 6.1.2 and Argon's dnd5e module 6.1.3.

## How it works

Argon's compact style (`hudStyle` = `fantasy`) lays its bar out at a fixed size, measures it, and applies
`scale(min(1, room / width) * barScale)`, with `barScale` at most 1. Raising that limit would let the bar run over the
sidebar, because `barScale` is applied after the fit.

So the module makes the bar's natural size bigger instead (`styles/argon-size.css`): the contents of the bar and of the
trays get a CSS `zoom`, and the few lengths on the elements Argon measures (`.ech-bar`, `.features-container`,
`.ech-trays`) are multiplied to match. Argon's own fitting, docking, dragging and minimising then work on the bigger
bar. None of Argon's settings are touched.

The size is the client setting `size` (percent, 100-300, default 150), passed to the stylesheet as `--gs-argon-size` on
the root element. Argon's `ResizeObserver` on the bar refits it when that changes.

The stylesheet repeats a few of Argon's own lengths. If an Argon update changes its compact layout, compare them with
its `styles/module.css`.

### Other features (dnd5e, compact style)

`scripts/other-features.mjs` adds one more `ActionPanel` through `CoreHUD.defineMainPanels`, in a microtask after the
`argonInit` hook: Argon's dnd5e module finds Action, Bonus, Reaction and Special by index in `ui.ARGON.components.main`, so
this panel has to come last. It lists the actor's items that none of the other panels' buttons (or an NPC's weapon sets)
stand for, so it follows Argon's own settings (`scripts/placement.mjs`). The buttons are instances of Argon's own dnd5e item
button class, taken from a button that's already there because Argon doesn't export it. Pins and button order are saved
under the panel's class name, `GrainserverOtherPanel`.

### Movement buttons (dnd5e, compact style)

`scripts/movement-buttons.mjs` puts a button per movement type after Argon's weapon sets and sets the token's
`movementAction`, as Foundry's token HUD does. Argon draws the portrait again on every change to the actor or its effects,
so the buttons are drawn from `renderPortraitPanelArgonComponent`, and from `updateToken` when the movement type changes.
Which types are offered is in `scripts/movement.mjs`: walk, those the creature has a speed for (now, on its sheet or from
its species, so a condition that brings speeds to 0 doesn't hide them), and the one in use. Hidden dnd5e types (jump) aren't.

### Hover cards (dnd5e, compact style)

`scripts/hover-details.mjs` wraps `getTooltipData` on each item button as it renders, and replaces the card's detail rows
with ones built from dnd5e's labels (`scripts/details.mjs`). The weapon-set squares get Argon's own tooltip on hover.

## Development

- `npm test` runs the unit tests.
- `node tests/live/run-live.mjs [instance]` runs the live test on a private Foundry v14 instance with FoundryKeeper's
  `fk-live` tool (Adam-PC, with `FK_LIVE_HOME` set to the `live-test-v14` folder). It needs unzipped copies of
  `enhancedcombathud` and `enhancedcombathud-dnd5e` in `argon-test-modules` there. If Monster Notes, Monster Prompts or Token Speed
  are checked out beside it, the movement buttons are also tried with those switched on. Screenshots go to
  `argon-size-shots`.

## Releases

Every merge to `main` publishes a GitHub release (`.github/workflows/release.yml`): version = MAJOR.MINOR from
`module.json` plus the workflow run number, and the zip + `module.json` are attached so the manifest URL above
always points at the latest build.
