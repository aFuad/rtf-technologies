import assert from "node:assert/strict";
import { test } from "node:test";
import { markOutline } from "../../src/logo/mark.js";
import {
  bakuShapes,
  overlap,
  planOldQuarter,
} from "../../src/scene/city/baku.js";
import { growthAt } from "../../src/scene/city/city.js";
import {
  BOWL_STEPS,
  ID_STEPS,
  planCity,
  STYLE,
} from "../../src/scene/city/plan.js";
import { CAMERA_SET_NAMES, cameraAt } from "../../src/stops.js";

const buildings = [...planCity(), ...planOldQuarter()];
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
  const onTheGround = (all) => all.filter(({ from }) => from === 0).length;
  assert.equal(onTheGround(planCity()), 422);
  assert.equal(onTheGround(planOldQuarter()), 133);
  assert.deepEqual([...planCity(), ...planOldQuarter()], buildings);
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

test("what stands outside the mark lies flat at the opening and at contact", () => {
  const mark = markOutline(BOWL_STEPS * 8);
  const outside = bakuShapes().filter(({ at }) => !isInside(at, mark));
  assert.ok(outside.length > 1000);
  for (const { facade } of outside) assert.ok(facade[3] >= STYLE.hillside);
  for (const position of [0, 0.3, 0.54, 4.42, 5]) {
    assert.equal(growthAt(position).hill, 0);
  }
});

test("buildings are as high as designed, and grow during the descent", () => {
  const roofs = buildings.map(({ height }) => height);
  assert.ok(Math.min(...roofs) > 0.1);
  assert.ok(Math.max(...roofs) < 14);
  assert.deepEqual(growthAt(0), {
    buildings: 0.34,
    places: 0,
    hill: 0,
    gild: 0,
  });
  assert.deepEqual(growthAt(1), {
    buildings: 1,
    places: 1,
    hill: 1,
    gild: 0,
  });
  assert.equal(growthAt(0.3).places, 0);
  assert.ok(Math.abs(growthAt(0.45).places - 0.75) < 1e-9);
  assert.equal(growthAt(0.6).places, 1);
  assert.ok(Math.abs(growthAt(0.64).hill - 0.75) < 1e-9);
  assert.equal(growthAt(0.74).hill, 1);
  assert.equal(growthAt(4.3).hill, 1);
  assert.ok(Math.abs(growthAt(4.36).hill - 0.5) < 1e-9);
});

test("in the climb the city sinks flat and then turns to gold", () => {
  assert.deepEqual(growthAt(4.2), growthAt(1));
  assert.ok(Math.abs(growthAt(4.46).places - 0.5) < 1e-9);
  assert.equal(growthAt(4.5).gild, 0);
  assert.equal(growthAt(4.72).places, 0);
  assert.ok(Math.abs(growthAt(4.75).gild - 0.5) < 1e-9);
  assert.ok(Math.abs(growthAt(4.85).buildings - 0.015) < 1e-9);
  assert.equal(growthAt(5).gild, 1);
  for (let step = 420; step < 500; step++) {
    const [now, next] = [growthAt(step / 100), growthAt((step + 1) / 100)];
    assert.ok(next.buildings <= now.buildings && next.places <= now.places);
    assert.ok(next.gild >= now.gild);
  }
});

test("no two buildings stand in each other at the edge of the old quarter", () => {
  const square = (x) => [[x, 0], [x + 2, 0], [x + 2, 2], [x, 2]]; // prettier-ignore
  assert.ok(overlap(square(0), square(1)));
  assert.ok(!overlap(square(0), square(2)));
  const blocks = planCity();
  for (const { outline } of planOldQuarter()) {
    assert.ok(!blocks.some((block) => overlap(outline, block.outline)));
  }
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

// Board and papers: `places/design.js` and `places/ai.js`.
test("no building reaches into the design board", () => {
  const board = { left: 38.6, right: 53.8, front: 76.3, back: 79, foot: 0.23 };
  for (const { outline, height } of buildings) {
    const xs = outline.map(([x]) => x);
    const ys = outline.map(([, y]) => y);
    const overlaps =
      Math.max(...xs) > board.left &&
      Math.min(...xs) < board.right &&
      Math.max(...ys) > board.front &&
      Math.min(...ys) < board.back;
    assert.ok(!overlaps || height < board.foot, `${outline[0]}: ${height}`);
  }
});

test("no building covers a sorted paper at the AI stop", () => {
  const turn = 0.42;
  const papers = Array.from({ length: 9 }, (_, i) => {
    const along = 5.7 - 0.875 + (i / 8) * (2 * 2.15 + 1.75);
    return [
      28.6 + Math.cos(turn) * along + Math.sin(turn) * 0.62,
      46.5 + Math.sin(turn) * along - Math.cos(turn) * 0.62,
      0.75, // the lower edge of the lowest row
    ];
  });
  for (const cameraSet of CAMERA_SET_NAMES) {
    const { at } = cameraAt(2, { width: 1440, height: 900, cameraSet });
    for (const paper of papers) {
      for (let step = 0; step <= 400; step++) {
        const [x, y, up] = at.map((a, i) => a + ((paper[i] - a) * step) / 400);
        const covering = buildings.find(
          ({ outline, height }) => height > up && isInside([x, y], outline),
        );
        assert.equal(covering, undefined, `${cameraSet}: ${paper}`);
      }
    }
  }
});
