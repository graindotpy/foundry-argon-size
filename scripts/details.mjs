/**
 * Range, area, to hit, save and damage of an item or one of its activities, read from the labels dnd5e prepares.
 * No Foundry globals.
 */
const unique = values => [...new Set(values.filter(v => v))];

function rangeOf(activity, item) {
  // dnd5e keeps a weapon's own range on the item, unless the attack overrides it.
  const own = (activity.type === "attack") && (item.type === "weapon") && !activity.range?.override;
  const labels = (own ? item.labels : activity.labels) ?? {};
  return [labels.reach, labels.range];
}

function saveOf(activity, { abilityLabel, or }) {
  const { ability, dc } = activity.save ?? {};
  if ( !dc?.value ) return null;
  return { dc: dc.value, ability: or([...(ability ?? [])].map(abilityLabel).filter(a => a)) };
}

/**
 * @param {object} item             The item.
 * @param {object[]} activities     Its activities to describe.
 * @param {object} words
 * @param {(key: string) => string} words.abilityLabel  An ability's name.
 * @param {(parts: string[]) => string} words.or        "a or b".
 * @returns {{range: string[], target: string[], toHit: string[], save: {dc: number, ability: string}[], damage: string[]}}
 */
export function describe(item, activities, words) {
  const saves = activities.map(a => saveOf(a, words)).filter(s => s);
  const ranges = unique(activities.flatMap(a => rangeOf(a, item)));
  return {
    range: ranges.length ? ranges : unique([item.labels?.reach, item.labels?.range]),
    target: unique(activities.map(a => a.labels?.target)),
    toHit: unique(activities.map(a => a.labels?.toHit)),
    save: saves.filter((s, i) => saves.findIndex(o => (o.dc === s.dc) && (o.ability === s.ability)) === i),
    // One activity's damage parts are rolled together. Different activities are different uses.
    damage: unique(activities.map(a => (a.labels?.damage ?? []).map(d => d.label).filter(l => l).join(" + ")))
  };
}
