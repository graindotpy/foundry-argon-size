/**
 * Which ways of moving a creature can be switched between on the bar. No Foundry globals.
 */

/** The way every creature moves unless it's told otherwise. */
const BASE = "walk";

/**
 * Whether a creature has a speed of its own for a way of moving. Conditions such as grappled bring every speed down to
 * 0 for a while, so what's on its sheet or comes from its species counts too.
 * @param {string} type
 * @param {object} speeds
 * @param {Record<string, number>} [speeds.now]      Its speeds as they are now.
 * @param {Record<string, string>} [speeds.sheet]    As stored on the sheet: formulas.
 * @param {Record<string, string>} [speeds.species]  As given by its species: formulas.
 * @param {(formula: string) => number} speeds.number  What a formula comes to.
 */
export function hasOwnSpeed(type, { now, sheet, species, number }) {
  return (now?.[type] > 0) || [sheet?.[type], species?.[type]].some(formula => !!formula && (number(formula) > 0));
}

/**
 * The movement types to offer, or none if there's nothing to switch between.
 * @param {object} options
 * @param {string[]} options.actions   Every movement type, in order.
 * @param {string} options.current     The one the token uses now. Always listed, so the bar never hides what it is.
 * @param {(type: string) => boolean} options.hasSpeed
 * @returns {string[]}
 */
export function movementChoices({ actions, current, hasSpeed }) {
  const choices = actions.filter(id => (id === BASE) || (id === current) || hasSpeed(id));
  return choices.length > 1 ? choices : [];
}

/** How many buttons to stack: the bar is three of them high. */
export function rowsFor(count) {
  return count <= 3 ? count : Math.ceil(count / 2);
}
