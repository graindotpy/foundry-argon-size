# [Grainserver] Argon Bar Size

A Foundry VTT v14 module that makes the compact bar of [Argon - Combat HUD](https://github.com/theripper93/enhancedcombathud)
bigger. The GM-facing guide is [GUIDE.md](GUIDE.md).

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
bar. Nothing in Argon is patched and none of its settings are touched.

The size is the client setting `size` (percent, 100-300, default 150), passed to the stylesheet as `--gs-argon-size` on
the root element. Argon's `ResizeObserver` on the bar refits it when that changes.

The stylesheet repeats a few of Argon's own lengths. If an Argon update changes its compact layout, compare them with
its `styles/module.css`.

## Development

- `npm test` runs the unit tests.
- `node tests/live/run-live.mjs [instance]` runs the live test on a private Foundry v14 instance with FoundryKeeper's
  `fk-live` tool (Adam-PC, with `FK_LIVE_HOME` set to the `live-test-v14` folder). It needs unzipped copies of
  `enhancedcombathud` and `enhancedcombathud-dnd5e` in `argon-test-modules` there. Screenshots go to `argon-size-shots`.

## Releases

Every merge to `main` publishes a GitHub release (`.github/workflows/release.yml`): version = MAJOR.MINOR from
`module.json` plus the workflow run number, and the zip + `module.json` are attached so the manifest URL above
always points at the latest build.
