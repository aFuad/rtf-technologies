import assert from "node:assert/strict";
import { test } from "node:test";
import { isTall, windowKind } from "../../src/window-kind.js";

// The table for TS-49 in the test plan, and one pixel on both sides of limits.
const CASES = [
  [1024, 1366, "phone"],
  [768, 1024, "phone"],
  [360, 640, "phone"],
  [320, 520, "short"],
  [427, 341, "short"],
  [568, 320, "short"],
  [320, 256, "very-low"],
  [600, 490, "low", true],
  [640, 360, "low"],
  [844, 390, "low"],
  [1024, 768, "desktop", true],
  [1280, 1024, "desktop", true],
  [1000, 900, "desktop", true],
  [800, 800, "desktop", true],
  [1920, 1080, "desktop"],
  [599, 499, "short"],
  [600, 499, "low", true],
  [600, 500, "short"],
  [699, 500, "short"],
  [700, 500, "desktop", true],
  [700, 499, "low", true],
  [799, 800, "phone"],
  [360, 599, "short"],
  [360, 600, "phone"],
  [360, 319, "very-low"],
  [360, 320, "short"],
  [600, 200, "low"],
  [899, 600, "desktop", true],
  [900, 600, "desktop"],
  [674, 450, "low", true],
  [675, 450, "low"],
];

test("every window has exactly one kind", () => {
  for (const [width, height, kind, nearlySquare = false] of CASES) {
    assert.deepEqual(
      windowKind(width, height),
      { kind, nearlySquare },
      `${width} x ${height}`,
    );
  }
});

test("phones of every height use the tall cameras", () => {
  assert.deepEqual(
    ["desktop", "low", "phone", "short", "very-low"].map(isTall),
    [false, false, true, true, true],
  );
});
