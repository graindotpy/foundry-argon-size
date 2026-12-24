/**
 * [Grainserver] Argon Bar Size
 * Argon - Combat HUD draws its compact bar at one size and only ever scales it down. This makes the bar's contents
 * bigger in the stylesheet, so Argon measures a bigger bar and still does its own fitting: it centres the bar and
 * shrinks it when it would reach the sidebar or the scene controls.
 */
import { SIZE, sizeFactor } from "./size.mjs";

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
});
