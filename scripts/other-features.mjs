/**
 * "Other features" on Argon's compact bar: a tray with everything that has no button of its own.
 * It's one more of Argon's own panels, filled with Argon's own item buttons, so hovering, clicking, right-clicking and
 * pinning work as they do elsewhere on the bar.
 */
import { shownDocuments, unplacedItems } from "./placement.mjs";

const flat = buttons => buttons.flatMap(b => b?.button1 || b?.button2 ? [b.button1, b.button2] : [b]);

export function addOtherFeatures(CoreHUD, getShow) {
  const { MAIN } = CoreHUD.ARGON;

  class GrainserverOtherButton extends MAIN.BUTTONS.ButtonPanelButton {
    constructor(items, ItemButton) {
      super();
      this.items = items;
      this._ItemButton = ItemButton;
    }

    get id() { return "gs-other-features"; }
    get label() { return "GSAS.Other.Button"; }
    get icon() { return "icons/svg/aura.svg"; }

    async _getPanel() {
      const buttons = this.items.map(item => new this._ItemButton({ item }));
      return new MAIN.BUTTON_PANELS.ButtonPanel({ id: this.id, buttons });
    }
  }

  // Argon saves the order of a panel's buttons and its pins under the class's name, so this must not be renamed.
  class GrainserverOtherPanel extends MAIN.ActionPanel {
    get classes() { return [...super.classes, "gs-other-features"]; }
    get label() { return "GSAS.Other.Panel"; }

    async _getButtons() {
      const actor = this.actor;
      if ( !ui.ARGON.isFantasy || !actor ) return [];
      const { main, weaponSets } = ui.ARGON.components;
      // Argon asks its panels for their buttons in turn, and this one comes last.
      const buttons = flat(main.filter(p => p !== this).flatMap(p => p._preparedButtons ?? p._buttons ?? []));
      const ItemButton = buttons.find(b => b instanceof MAIN.BUTTONS.ItemButton)?.constructor;
      if ( !ItemButton ) return [];
      const shown = [...shownDocuments(buttons)];
      if ( actor.type === "npc" ) {
        for ( const { primary, secondary } of Object.values(await weaponSets._getSets()) ) shown.push(primary, secondary);
      }
      const items = unplacedItems({ items: [...actor.items], shown, actorType: actor.type, show: getShow() });
      return items.length ? [new GrainserverOtherButton(items, ItemButton)] : [];
    }
  }

  CoreHUD.defineMainPanels([GrainserverOtherPanel]);
}
