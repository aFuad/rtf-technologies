import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { test } from "node:test";
import { MARK_PATH, markOutline } from "../../src/logo/mark.js";

test("the outline is the Founder's logo", async () => {
  const logo = await readFile(
    new URL("../../src/images/rtf-logo-white.svg", import.meta.url),
    "utf8",
  );
  assert.ok(logo.includes(` d="${MARK_PATH}`));
});

test("the polygon has the corners of the path", () => {
  // Straight parts of the path, read one by one, turned to y upwards.
  let x = 0;
  let y = 0;
  const corners = [];
  for (const [, command, rest] of MARK_PATH.matchAll(/([MHVLAZ])([^A-Z]*)/g)) {
    const numbers = rest.trim().split(/\s+/).map(Number);
    if (command === "H") x = numbers[0];
    else if (command === "V") y = numbers[0];
    else if (command !== "Z") [x, y] = numbers.slice(-2);
    if (command !== "Z") corners.push([x, 100 - y]);
  }
  const outline = markOutline();
  for (const [cx, cy] of corners) {
    assert.ok(
      outline.some(([px, py]) => Math.hypot(px - cx, py - cy) < 0.03),
      `${cx}, ${cy}`,
    );
  }
  assert.equal(
    outline.length,
    corners.length + 15,
    "only the bowl adds points",
  );
});
