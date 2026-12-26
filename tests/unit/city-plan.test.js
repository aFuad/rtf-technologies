import assert from "node:assert/strict";
import { test } from "node:test";
import { markOutline } from "../../src/logo/mark.js";
import { growthAt } from "../../src/scene/city/city.js";
import { BOWL_STEPS, ID_STEPS, planCity } from "../../src/scene/city/plan.js";
import { CAMERA_SET_NAMES, cameraAt } from "../../src/stops.js";

const buildings = planCity();
const sidesOf = (polygon) =>
  polygon.map((point, index) => [point, polygon[(index + 1) % polygon.length]]);

function isInside([x, y], polygon) {
  let inside = false;
  for (const [a, b] of sidesOf(polygon)) {
    if (
      a[1] > y !== b[1] > y &&
      x < ((b[0] - a[0]) * (y - a[1])) / (b[1] - a[1]) + a[0]
    ) {
      inside = !inside;
    }
  }
  return inside;
}

function distanceToSide([x, y], [a, b]) {
  const way = [b[0] - a[0], b[1] - a[1]];
  const length = way[0] ** 2 + way[1] ** 2;
  const part = length
    ? ((x - a[0]) * way[0] + (y - a[1]) * way[1]) / length
    : 0;
  const near = Math.min(1, Math.max(0, part));
  return Math.hypot(x - a[0] - way[0] * near, y - a[1] - way[1] * near);
}
const distanceToEdge = (point, polygon) =>
  Math.min(...sidesOf(polygon).map((side) => distanceToSide(point, side)));

test("the city is the one in the approved pictures", () => {
  const onTheGround = buildings.filter(({ from }) => from === 0);
  assert.equal(onTheGround.length, 494);
  assert.deepEqual(planCity(), buildings);
});

test("no building crosses the outline of the Founder's mark", () => {
  const mark = markOutline(BOWL_STEPS * 8);
  for (const { outline } of buildings) {
    // Along every side, not only at the corners: the T cuts into the R.
    for (const [a, b] of sidesOf(outline)) {
      for (let step = 0; step < 10; step++) {
        const point = a.map((value, i) => value + ((b[i] - value) * step) / 10);
        // Some buildings stand exactly on the T's edge.
        const fits =
          isInside(point, mark) || distanceToEdge(point, mark) < 1e-9;
        assert.ok(fits, `${point} lies outside the mark`);
      }
    }
    // And no corner of the mark lies inside a building.
    const caught = mark.find(
      (corner) =>
        isInside(corner, outline) && distanceToEdge(corner, outline) > 1e-9,
    );
    assert.equal(caught, undefined);
  }
});

test("buildings are as high as designed, and grow during the descent", () => {
  const roofs = buildings.map(({ height }) => height);
  assert.ok(Math.min(...roofs) > 0.3);
  assert.ok(Math.max(...roofs) < 14);
  assert.deepEqual(growthAt(0), { buildings: 0.34, places: 0 });
  assert.deepEqual(growthAt(1), { buildings: 1, places: 1 });
  assert.equal(growthAt(0.3).places, 0);
  assert.ok(Math.abs(growthAt(0.45).places - 0.75) < 1e-9);
  assert.equal(growthAt(0.6).places, 1);
});

test("windows get the same id in every pixel of a building", () => {
  for (const { id } of buildings) {
    assert.ok(Number.isInteger(id * ID_STEPS));
    assert.equal(Math.fround(id), id);
  }
});

test("the camera never comes closer than 2 units to a building", () => {
  for (const cameraSet of CAMERA_SET_NAMES) {
    const view = { width: 1440, height: 900, cameraSet };
    for (let step = 0; step <= 900; step++) {
      // From 4.5 on the camera is high above the city again.
      const position = step / 200;
      const { at } = cameraAt(position, view);
      const rise = growthAt(position).buildings;
      for (const { outline, height } of buildings) {
        const above = Math.max(0, at[2] - height * rise);
        if (above >= 2) continue;
        const [x, y] = at;
        if (Math.hypot(x - outline[0][0], y - outline[0][1]) > 12) continue;
        const beside = isInside([x, y], outline)
          ? 0
          : distanceToEdge([x, y], outline);
        const distance = Math.hypot(above, beside);
        assert.ok(distance >= 2, `${cameraSet} at ${position}: ${distance}`);
      }
    }
  }
});
