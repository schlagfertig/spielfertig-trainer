import { test } from "node:test";
import assert from "node:assert/strict";
import { songsVisible } from "../src/lib/labs.js";

test("Songablauf: im Web (Demo aus) ohne Labs sichtbar", () => {
  assert.equal(songsVisible(false, false), true);
  assert.equal(songsVisible(true, false), true);
});

test("Songablauf: Store-Build/native (Demo an) weiterhin nur mit Labs", () => {
  assert.equal(songsVisible(false, true), false);
  assert.equal(songsVisible(true, true), true);
});
