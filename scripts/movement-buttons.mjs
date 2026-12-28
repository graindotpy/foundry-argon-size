/**
 * Buttons on Argon's compact bar to switch how a creature moves (walk, fly, swim...). They set the same thing as the
 * movement menu you get by right-clicking the token, so the ruler, its costs and Argon's own movement bar follow.
 */
import { hasOwnSpeed, movementChoices, rowsFor } from "./movement.mjs";

/** The token behind the bar. Argon keeps the one on the canvas, or its document if it was opened from an actor. */
const barToken = () => ui.ARGON._token?.document ?? ui.ARGON._token ?? null;

function choicesFor(token, actor) {
  const { speeds: now, fromSpecies: species } = actor.system.attributes?.movement ?? {};
  const sheet = actor.system._source.attributes?.movement?.speeds;
  const rollData = actor.getRollData();
  const number = formula => dnd5e.utils.simplifyBonus(formula, rollData);
  return movementChoices({
    actions: Object.keys(CONFIG.Token.movement.actions),
    current: token.movementAction,
    hasSpeed: id => {
      const type = CONFIG.DND5E.movementTypes[id];
      // Everyone can jump, and dnd5e gives them all a speed for it, so it's no way of moving to switch to.
      if ( !type || type.hidden || !CONFIG.Token.movement.actions[id].canSelect(token) ) return false;
      return hasOwnSpeed(id, { now, sheet, species, number });
    }
  });
}

function makeButton(id, token, actor) {
  const { label, img, icon } = CONFIG.Token.movement.actions[id];
  const { speeds, units } = actor.system.attributes.movement;
  const name = game.i18n.localize(label);
  const button = document.createElement("button");
  button.type = "button";
  button.className = "gs-move";
  button.dataset.movementAction = id;
  const own = (id in CONFIG.DND5E.movementTypes) && Number.isFinite(speeds?.[id]);
  const text = own ? game.i18n.format("GSAS.Movement.Speed", { name, speed: dnd5e.utils.formatLength(speeds[id], units) }) : name;
  button.dataset.tooltipText = text;
  button.setAttribute("aria-label", text);
  button.setAttribute("aria-pressed", String(id === token.movementAction));
  const picture = document.createElement(img ? "img" : "i");
  if ( img ) { picture.src = img; picture.alt = ""; }
  else picture.className = icon;
  button.append(picture);
  button.addEventListener("click", () => {
    if ( id !== token.movementAction ) token.update({ movementAction: id });
  });
  return button;
}

/** Draw the buttons next to the attacks beside the portrait, in place of any that are there. */
function draw(hero) {
  const old = hero?.querySelector(".gs-movement");
  if ( old?.contains(game.tooltip.element) ) game.tooltip.deactivate();
  old?.remove();
  const token = barToken();
  const actor = ui.ARGON._actor;
  if ( !hero || !ui.ARGON.isFantasy || !token || !actor?.system.attributes?.movement ) return;
  const choices = choicesFor(token, actor);
  if ( !choices.length ) return;
  const group = document.createElement("div");
  group.className = "gs-movement";
  group.style.setProperty("--gs-rows", rowsFor(choices.length));
  group.append(...choices.map(id => makeButton(id, token, actor)));
  hero.querySelector(".weapon-sets")?.after(group);
}

export function addMovementButtons() {
  // Argon draws the portrait again whenever the creature or its conditions change, which is when its speeds can.
  Hooks.on("renderPortraitPanelArgonComponent", (portrait, element) => draw(element.closest(".ech-hero")));
  Hooks.on("updateToken", (token, changes) => {
    if ( ("movementAction" in changes) && (token === barToken()) ) draw(ui.ARGON.element?.querySelector(".ech-hero"));
  });
}
