/**
 * Hover cards on Argon's compact bar. Argon draws the cards; this fills in what they leave out (it shows no range for
 * a melee weapon, and none for a feature without an action type) and adds one to the small weapon sets, which have none.
 */
import { describe } from "./details.mjs";

const wrapped = new WeakSet();
const L = "enhancedcombathud-dnd5e.tooltip";

/** dnd5e only fills in a melee weapon's usual reach when it's stored as empty, not when it's missing altogether. */
function defaultReach(item) {
  if ( (item.type !== "weapon") || (item.system.attackType === "ranged") ) return null;
  const { convertLength, defaultUnits, formatLength } = dnd5e.utils;
  const units = item.system.range?.units || defaultUnits("length");
  const { value } = convertLength(item.system.properties?.has("rch") ? 10 : 5, "ft", { to: units, legacy: false });
  return game.i18n.format("DND5E.RANGE.Formatted.Reach", { reach: formatLength(value, units) });
}

/** The rows of a card, as Argon's template takes them: HTML in value. */
function rows(item, activity) {
  const activities = activity ? [activity] : [...(item.system.activities ?? [])].filter(a => a.canUse !== false);
  const or = parts => game.i18n.getListFormatter({ type: "disjunction" }).format(parts);
  const d = describe(item, activities, { or, defaultReach, abilityLabel: key => CONFIG.DND5E.abilities[key]?.label });
  const save = d.save.map(s => game.i18n.format("GSAS.Hover.DC", s).trim());
  return [
    [`${L}.range.name`, d.range], [`${L}.target.name`, d.target], [`${L}.toHit.name`, d.toHit],
    ["GSAS.Hover.Save", save], [`${L}.damage.name`, d.damage]
  ].filter(([, values]) => values.length)
    .map(([label, values]) => ({ label, value: values.map(v => foundry.utils.escapeHTML(v)).join("<br>") }))
    // Damage is the longest value, often of two types, so it gets a line of the card to itself.
    .map(row => row.label === `${L}.damage.name` ? { ...row, value: `<span class="gs-card-wide">${row.value}</span>` } : row);
}

/** Give one of Argon's item buttons fuller cards. */
function enrich(button) {
  if ( wrapped.has(button) ) return button;
  wrapped.add(button);
  const original = button.getTooltipData;
  button.getTooltipData = async function() {
    const data = await original.call(this);
    const item = this.item;
    // Argon leaves the details out for a player looking at an unidentified item.
    if ( !data || !item?.system || (!game.user.isGM && (item.system.identified === false)) ) return data;
    data.details = rows(item, this.isActivity ? this.activity : null);
    return data;
  };
  return button;
}

/** Hover on one square of a weapon set. An empty square shows its neighbour's card, as both belong to one set. */
async function showSetCard(weaponSets, square) {
  const slots = (await weaponSets._getSets())[square.dataset.set] ?? {};
  const item = slots[square.dataset.slot] ?? slots.primary ?? slots.secondary;
  const ItemButton = ui.ARGON.itemButtons.find(b => b.isWeaponSet)?.constructor;
  if ( !item || !ItemButton ) return;
  const data = await enrich(new ItemButton({ item })).getTooltipData();
  if ( !data || !square.matches(":hover") ) return;
  await new CONFIG.ARGON.CORE.Tooltip(data, square, null).render();
}

export function addHoverDetails() {
  Hooks.on("renderItemButtonArgonComponent", button => {
    if ( ui.ARGON.isFantasy ) enrich(button);
  });
  Hooks.on("renderWeaponSetsArgonComponent", (weaponSets, element) => {
    if ( !ui.ARGON.isFantasy || !game.settings.get("enhancedcombathud", "showTooltips") ) return;
    for ( const square of element.querySelectorAll(".set") ) {
      square.addEventListener("mouseenter", () => showSetCard(weaponSets, square));
    }
  });
}
