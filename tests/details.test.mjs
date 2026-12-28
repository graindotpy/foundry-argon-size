import assert from "node:assert/strict";
import { test } from "node:test";
import { describe } from "../scripts/details.mjs";

const words = { defaultReach: () => null, or: parts => parts.join(" or "), abilityLabel: key => ({ con: "Constitution", dex: "Dexterity" })[key] };
const dmg = (...labels) => labels.map(label => ({ label }));

test("a melee weapon shows its reach, a thrown one both", () => {
  const attack = { type: "attack", range: {}, labels: { toHit: "+8", damage: dmg("2d8 + 5 slashing", "1d6 necrotic") } };
  const melee = describe({ type: "weapon", labels: { reach: "reach 5 ft" } }, [attack], words);
  assert.deepEqual(melee, { range: ["reach 5 ft"], target: [], toHit: ["+8"], save: [], damage: ["2d8 + 5 slashing + 1d6 necrotic"] });
  const thrown = { type: "weapon", labels: { reach: "reach 5 ft", range: "20/60 ft" }, system: { properties: new Set(["thr"]) } };
  assert.deepEqual(describe(thrown, [attack], words).range, ["reach 5 ft", "20/60 ft"]);
});

test("an attack that overrides its weapon's range shows its own", () => {
  const attack = { type: "attack", range: { override: true }, labels: { range: "30 ft" } };
  assert.deepEqual(describe({ type: "weapon", labels: { reach: "reach 5 ft" } }, [attack], words).range, ["30 ft"]);
});

test("a melee weapon with no reach stored shows the usual one", () => {
  const attack = { type: "attack", range: {}, labels: {} };
  const usual = { ...words, defaultReach: item => (item.type === "weapon" ? "reach 5 ft" : null) };
  assert.deepEqual(describe({ type: "weapon", labels: {} }, [attack], usual).range, ["reach 5 ft"]);
  assert.deepEqual(describe({ type: "weapon", labels: { range: "60 ft" } }, [attack], usual).range, ["60 ft"]);
  assert.deepEqual(describe({ type: "feat" }, [attack], usual).range, []);
  assert.deepEqual(describe({ type: "weapon", labels: {} }, [{ ...attack, attack: { type: { value: "ranged" } } }], usual).range, []);
});

test("a natural weapon's ranged attack shows no reach", () => {
  const attack = { type: "attack", attack: { type: { value: "ranged" } }, range: {}, labels: {} };
  const spit = { type: "weapon", labels: { reach: "reach 5 ft", range: "30/60 ft" }, _source: { system: { range: { reach: 5 } } } };
  assert.deepEqual(describe(spit, [attack], words).range, ["30/60 ft"]);
});

test("a natural weapon with only a distance stored shows that, not an assumed reach", () => {
  const attack = { type: "attack", attack: { type: { value: "melee" } }, range: {}, labels: {} };
  const claw = { type: "weapon", labels: { reach: "reach 5 ft", range: "10 ft" }, _source: { system: { range: { reach: null, value: 10 } } } };
  assert.deepEqual(describe(claw, [attack], words).range, ["10 ft"]);
  claw._source.system.range.reach = 5;
  assert.deepEqual(describe(claw, [attack], words).range, ["reach 5 ft", "10 ft"]);
});

test("a feature shows its save, area and damage", () => {
  const save = { type: "save", save: { ability: new Set(["con"]), dc: { value: 15 } }, labels: { range: "Self", target: "10 ft emanation", damage: dmg("2d6 poison") } };
  assert.deepEqual(describe({ type: "feat" }, [save], words),
    { range: ["Self"], target: ["10 ft emanation"], toHit: [], save: [{ dc: 15, ability: "Constitution" }], damage: ["2d6 poison"] });
});

test("several activities are listed once each", () => {
  const save = (ability, damage) => ({ type: "save", save: { ability: new Set(ability), dc: { value: 13 } }, labels: { range: "30 ft", damage: dmg(damage) } });
  const got = describe({ type: "feat" }, [save(["con", "dex"], "1d6 cold"), save(["con", "dex"], "2d6 fire")], words);
  assert.deepEqual(got, { range: ["30 ft"], target: [], toHit: [], save: [{ dc: 13, ability: "Constitution or Dexterity" }], damage: ["1d6 cold", "2d6 fire"] });
});

test("a feature with no activities has no details, a weapon still has its range", () => {
  const none = { range: [], target: [], toHit: [], save: [], damage: [] };
  assert.deepEqual(describe({ type: "feat" }, [], words), none);
  assert.deepEqual(describe({ type: "weapon", labels: { range: "60 ft" } }, [], words), { ...none, range: ["60 ft"] });
});
