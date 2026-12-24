import assert from "node:assert/strict";
import { test } from "node:test";
import { SIZE, sizeFactor } from "../scripts/size.mjs";

test("a percentage becomes the factor the stylesheet uses", () => {
  assert.equal(sizeFactor(100), 1);
  assert.equal(sizeFactor(150), 1.5);
  assert.equal(sizeFactor(300), 3);
});

test("sizes outside the range stop at its ends", () => {
  assert.equal(sizeFactor(20), SIZE.min / 100);
  assert.equal(sizeFactor(5000), SIZE.max / 100);
});

test("anything that isn't a number gives the default", () => {
  for ( const bad of [undefined, null, NaN, "big"] ) assert.equal(sizeFactor(bad), SIZE.initial / 100);
});
