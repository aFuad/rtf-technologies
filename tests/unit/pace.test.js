import assert from "node:assert/strict";
import { test } from "node:test";
import { createWay } from "../../src/scene/journey.js";
import { calculatePace } from "../../tools/pace.mjs";

const tables = calculatePace();

// `motion.md`, section 3a: position after each tenth of the movement.
const EXPECTED = {
  wide: [
    [0.22, 0.35, 0.48, 0.6, 0.69, 0.78, 0.83, 0.87, 0.92],
    [0.13, 0.2, 0.27, 0.34, 0.41, 0.5, 0.59, 0.69, 0.79],
    [0.11, 0.16, 0.21, 0.25, 0.3, 0.34, 0.4, 0.54, 0.74],
    [0.12, 0.18, 0.23, 0.28, 0.34, 0.4, 0.49, 0.65, 0.78],
    [0.12, 0.18, 0.23, 0.28, 0.33, 0.38, 0.45, 0.56, 0.71],
  ],
  tall: [
    [0.21, 0.33, 0.45, 0.57, 0.66, 0.77, 0.83, 0.87, 0.91],
    [0.16, 0.23, 0.3, 0.37, 0.44, 0.53, 0.62, 0.71, 0.8],
    [0.14, 0.22, 0.29, 0.35, 0.43, 0.53, 0.62, 0.7, 0.8],
    [0.16, 0.23, 0.3, 0.37, 0.44, 0.54, 0.63, 0.72, 0.81],
    [0.12, 0.18, 0.23, 0.28, 0.33, 0.39, 0.46, 0.59, 0.73],
  ],
};

test("the pace is the one in motion.md, within 0.03 of a stop", () => {
  for (const [name, flights] of Object.entries(EXPECTED)) {
    const way = createWay(tables[name]);
    flights.forEach((row, flight) => {
      const from = way.degreesAt(flight);
      const to = way.degreesAt(flight + 1);
      row.forEach((expected, index) => {
        const degrees = from + ((to - from) * (index + 1)) / 10;
        const position = way.positionAt(degrees) - flight;
        assert.ok(
          Math.abs(position - expected) <= 0.0301,
          `${name}, flight ${flight}: ${position} instead of ${expected}`,
        );
      });
    });
  }
});

test("the descent is as long as in motion.md", () => {
  assert.ok(Math.abs(tables.wide.totals[0] - 98) < 1);
});

test("the way leads back exactly, and only forwards", () => {
  for (const table of Object.values(tables)) {
    const way = createWay(table);
    for (let step = 0; step <= 500; step++) {
      const position = step / 100;
      const back = way.positionAt(way.degreesAt(position));
      assert.ok(Math.abs(back - position) < 1e-9, `${back}, ${position}`);
    }
    for (const stop of [0, 1, 2, 3, 4, 5]) {
      assert.equal(way.positionAt(way.goalAt(stop)), stop);
    }
    for (const share of table.shares) {
      assert.ok(share.every((value, i) => !i || value > share[i - 1]));
    }
  }
});
