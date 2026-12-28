import assert from "node:assert/strict";
import { test } from "node:test";
import { shownDocuments, unplacedItems } from "../scripts/placement.mjs";

const item = (id, type = "feat", sort = 0) => ({ id, type, sort });
const names = items => items.map(i => i.id);

test("finds the items behind single, split and tray buttons", () => {
  const [a, b, c, d, e, f] = ["a", "b", "c", "d", "e", "f"].map(id => item(id));
  const activity = { id: "x", item: f };
  const buttons = [
    { _item: a }, { button1: { _item: b }, button2: { item: c } }, { items: [d, activity], itemsWithSpells: [{ buttons: [{ _item: e }] }] },
    { _item: null, item: null }, null
  ];
  assert.deepEqual([...shownDocuments(buttons)], [a, b, c, d, activity, e]);
});

test("lists what has no button, attacks first and in the sheet's order", () => {
  const items = [item("aura", "feat", 3), item("stench", "feat", 1), item("cleaver", "weapon", 0), item("spit", "weapon", 9), item("hide", "equipment"), item("curse", "spell")];
  const got = unplacedItems({ items, shown: [items[2], null], actorType: "npc", show: "npc" });
  assert.deepEqual(names(got), ["spit", "stench", "aura"]);
});

test("leaves out what dnd5e hides", () => {
  assert.deepEqual(unplacedItems({ items: [{ ...item("dormant"), isHidden: true }], shown: [], actorType: "npc", show: "npc" }), []);
});

test("a feature counts as shown when one of its activities is", () => {
  const breath = item("breath");
  assert.deepEqual(unplacedItems({ items: [breath], shown: [{ id: "act", item: breath }], actorType: "npc", show: "npc" }), []);
});

test("the setting decides whose features are listed", () => {
  const items = [item("sense"), item("spare sword", "weapon")];
  const get = (actorType, show) => names(unplacedItems({ items, shown: [], actorType, show }));
  assert.deepEqual(get("npc", "none"), []);
  assert.deepEqual(get("character", "npc"), []);
  assert.deepEqual(get("character", "all"), ["sense"]);
  assert.deepEqual(get("npc", "all"), ["spare sword", "sense"]);
});
