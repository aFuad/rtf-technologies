import assert from "node:assert/strict";
import { test } from "node:test";
import { pictureAt } from "../../src/app/still.js";

test("on the long page the picture changes half-way through a flight", () => {
  const at = (progress) => pictureAt({ long: true, progress });
  assert.deepEqual([0, 0.49, 0.51, 1].map(at), [0, 0, 1, 1]);
});

test("on the short page it changes at the middle of the window", () => {
  const places = [
    { top: 0, height: 1 },
    { top: 1, height: 1 },
  ];
  const at = (scrolled) => pictureAt({ long: false, scrolled, places });
  assert.deepEqual([0, 0.49, 0.5, 2].map(at), [0, 0, 1, 1]);
});
