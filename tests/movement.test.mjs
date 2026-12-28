import assert from "node:assert/strict";
import { test } from "node:test";
import { hasOwnSpeed, movementChoices, rowsFor } from "../scripts/movement.mjs";

// Foundry's own list and order.
const actions = ["walk", "fly", "swim", "burrow", "crawl", "climb", "jump", "blink", "displace"];
const choose = (own, current = "walk") => movementChoices({ actions, current, hasSpeed: id => own.includes(id) });

test("a dragon can walk, fly and swim, in Foundry's order", () => {
  assert.deepEqual(choose(["swim", "fly", "walk"]), ["walk", "fly", "swim"]);
});

test("a creature with one way to move gets no buttons", () => {
  assert.deepEqual(choose(["walk"]), []);
  assert.deepEqual(choose([]), []);
});

test("walking is always offered, so a ghost can be switched back", () => {
  assert.deepEqual(choose(["fly"], "fly"), ["walk", "fly"]);
  assert.deepEqual(choose(["fly"], "walk"), ["walk", "fly"]);
});

test("what the token is doing now is listed even without a speed for it", () => {
  assert.deepEqual(choose(["walk"], "crawl"), ["walk", "crawl"]);
  assert.deepEqual(choose(["walk", "fly"], "blink"), ["walk", "fly", "blink"]);
});

test("a speed counts if the creature has it now, on its sheet or from its species", () => {
  const number = formula => Number(formula) || 0;
  assert.equal(hasOwnSpeed("fly", { now: { fly: 80 }, sheet: {}, number }), true);
  // Grappled: every speed is 0 for now, but a dragon still has wings.
  assert.equal(hasOwnSpeed("fly", { now: { fly: 0 }, sheet: { fly: "80" }, number }), true);
  assert.equal(hasOwnSpeed("fly", { now: { fly: 0 }, sheet: {}, species: { fly: "30" }, number }), true);
  assert.equal(hasOwnSpeed("fly", { now: { fly: 0 }, sheet: { fly: "0" }, number }), false);
  assert.equal(hasOwnSpeed("fly", { number }), false);
});

test("buttons stack up to three high, then go into two columns", () => {
  assert.deepEqual([2, 3, 4, 5, 6].map(rowsFor), [2, 3, 2, 3, 3]);
});
