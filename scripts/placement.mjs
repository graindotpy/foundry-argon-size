/**
 * Which of a creature's items have no button on Argon's bar. No Foundry globals.
 * Argon only makes buttons for the action types it knows (action, bonus action, reaction, special, legendary, lair,
 * mythic), and an NPC's weapon sets hold three attacks. This looks at the buttons Argon made rather than repeating
 * its rules, so Argon's own settings are followed.
 */
export const SHOW = ["none", "npc", "all"];

/** An activity's item, or the item itself. */
const itemOf = doc => doc?.item ?? doc;

/** Every item and activity behind a list of Argon's buttons: single, split in two, or opening a tray. */
export function* shownDocuments(buttons) {
  for ( const button of buttons ?? [] ) {
    if ( !button ) continue;
    if ( button.button1 || button.button2 ) yield* shownDocuments([button.button1, button.button2]);
    else if ( Array.isArray(button.items) ) {
      yield* button.items;
      for ( const group of button.itemsWithSpells ?? [] ) yield* shownDocuments(group.buttons);
    }
    else {
      const doc = button._item ?? button.item;
      if ( doc ) yield doc;
    }
  }
}

/**
 * The items to list under "Other features": weapons first, then features, each in the sheet's order.
 * Weapons only count for NPCs, whose weapons are their attacks. A character's spare weapons are just luggage.
 */
export function unplacedItems({ items, shown, actorType, show }) {
  if ( (show === "none") || ((show !== "all") && (actorType !== "npc")) ) return [];
  const placed = new Set();
  for ( const doc of shown ) placed.add(itemOf(doc)?.id);
  const types = actorType === "npc" ? ["weapon", "feat"] : ["feat"];
  return items.filter(item => types.includes(item.type) && !item.isHidden && !placed.has(item.id))
    .sort((a, b) => (types.indexOf(a.type) - types.indexOf(b.type)) || ((a.sort ?? 0) - (b.sort ?? 0)));
}
