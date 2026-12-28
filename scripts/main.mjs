/**
 * [Grainserver] Argon Bar Size
 * Argon - Combat HUD draws its compact bar at one size and only ever scales it down. This makes the bar's contents
 * bigger in the stylesheet, so Argon measures a bigger bar and still does its own fitting: it centres the bar and
 * shrinks it when it would reach the sidebar or the scene controls.
 * In dnd5e it also adds the features Argon leaves off that bar (other-features.mjs), fuller hover cards
 * (hover-details.mjs) and buttons to switch between walking, flying and so on (movement-buttons.mjs).
 */
import { SIZE, sizeFactor } from "./size.mjs";
import { SHOW } from "./placement.mjs";
import { addOtherFeatures } from "./other-features.mjs";
import { addHoverDetails } from "./hover-details.mjs";
import { addMovementButtons } from "./movement-buttons.mjs";

const MOD = "grainserver-argon-size";

function applySize(percent) {
  document.documentElement.style.setProperty("--gs-argon-size", sizeFactor(percent));
}

Hooks.once("init", () => {
  const { min, max, step, initial } = SIZE;
  game.settings.register(MOD, "size", {
    name: "GSAS.Settings.Size.Name", hint: "GSAS.Settings.Size.Hint", scope: "client", config: true,
    type: new foundry.data.fields.NumberField({ required: true, nullable: false, min, max, step, initial }),
    // Argon watches the bar's size, so it fits the bar again by itself.
    onChange: applySize
  });
  applySize(game.settings.get(MOD, "size"));

  if ( game.system.id !== "dnd5e" ) return;
  game.settings.register(MOD, "otherFeatures", {
    name: "GSAS.Settings.Other.Name", hint: "GSAS.Settings.Other.Hint", scope: "client", config: true,
    type: new foundry.data.fields.StringField({ required: true, initial: "npc",
      choices: Object.fromEntries(SHOW.map(key => [key, `GSAS.Settings.Other.Choices.${key}`])) }),
    onChange: () => { if ( ui.ARGON?.rendered ) ui.ARGON.refresh(); }
  });
  addHoverDetails();
  addMovementButtons();
});

// Argon finds its own panels by their place in the list, so this one has to join after the system's module added them.
Hooks.on("argonInit", CoreHUD => {
  if ( game.system.id !== "dnd5e" ) return;
  queueMicrotask(() => addOtherFeatures(CoreHUD, () => game.settings.get(MOD, "otherFeatures")));
});
