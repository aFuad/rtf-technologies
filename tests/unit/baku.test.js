/** The character of Baku: `ux-spec.md`, section 10. */
import assert from "node:assert/strict";
import { test } from "node:test";
import {
  bakuShapes,
  lampStrips,
  planOldQuarter,
} from "../../src/scene/city/baku.js";
import { buildingGeometry } from "../../src/scene/city/buildings.js";
import {
  AVENUE,
  centreOf,
  inOldQuarter,
  planCity,
  STYLE,
} from "../../src/scene/city/plan.js";

const quarter = planOldQuarter();
const shapes = bakuShapes();
const trianglesIn = (...parts) =>
  buildingGeometry(...parts).attributes.position.count / 3;
/** From the middle of the hillside: how far, and how far right of "up". */
const seenFromTheMiddle = ({ at: [x, y] }) => ({
  away: Math.hypot(x - 46, y - 44),
  turn: Math.atan2(x - 46, y - 44),
});

test("Baku adds at most 2,400 triangles, its shapes and lamps together", () => {
  const before = 9107; // buildings of the city without it
  const lamps = lampStrips().reduce(
    (sum, { index }) => sum + index.count / 3,
    0,
  );
  const added =
    trianglesIn([...planCity(), ...quarter], shapes) + lamps - before;
  assert.ok(added <= 2400, `${added}`);
});

test("the same on every device", () => {
  assert.deepEqual(planOldQuarter(), quarter);
  assert.deepEqual(bakuShapes(), shapes);
});

test("the ordinary blocks leave the old quarter free", () => {
  for (const { outline } of planCity()) {
    assert.ok(!inOldQuarter(centreOf(outline)));
  }
  for (const { outline } of quarter) {
    assert.ok(inOldQuarter(centreOf(outline)));
  }
});

test("the web place has a forecourt behind the gate in the wall", () => {
  const edgeAt = (y) => AVENUE.x + AVENUE.halfWidth - AVENUE.narrows * y;
  for (const { outline } of quarter) {
    const [x, y] = centreOf(outline);
    if (y > 17 && y < 23) assert.ok(x - edgeAt(y) >= 5.6, `${x}, ${y}`);
  }
});

test("houses beside the avenue are of limestone and stay low", () => {
  const stone = planCity().filter(({ style }) => style === STYLE.house);
  assert.ok(stone.length > 60);
  for (const { height } of stone) assert.ok(height <= 3.85);
});

test("the blocks before the bay are low, so that the water shows behind them", () => {
  for (const { outline, height } of planCity()) {
    const [x, y] = centreOf(outline);
    if (x > 68 && y > 44) assert.ok(height <= 2.4, `${x}, ${y}: ${height}`);
  }
});

test("the hill closes round the city on its left, the bay is on its right", () => {
  const standing = shapes.filter(({ facade }) => facade[3] >= STYLE.hillside);
  for (const corner of standing) {
    const { away, turn } = seenFromTheMiddle(corner);
    assert.ok(away > 91 && away < 210);
    const [, , up] = corner.at;
    // On the right only the far shore and the derricks, both low.
    if (turn > 0.5) assert.ok(up <= 15);
    assert.ok(up < 22);
  }
  const derricks = standing.filter(({ facade }) => facade[3] === STYLE.derrick);
  assert.equal(derricks.length / 6, 5);
  for (const corner of derricks) {
    assert.ok(seenFromTheMiddle(corner).turn > 0.6);
  }
});

test("all fronts face the city, so that none is missing", () => {
  for (let i = 0; i < shapes.length; i += 3) {
    const [a, b, c] = shapes
      .slice(i, i + 3)
      .map(({ at: [x, y, up] }) => [x, up, -y]);
    const [u, v] = [b, c].map((point) => point.map((value, k) => value - a[k]));
    const across = [
      u[1] * v[2] - u[2] * v[1],
      u[2] * v[0] - u[0] * v[2],
      u[0] * v[1] - u[1] * v[0],
    ];
    const { normal } = shapes[i];
    const sum = across.reduce((all, value, k) => all + value * normal[k], 0);
    assert.ok(sum > 0, `${a}`);
  }
});
