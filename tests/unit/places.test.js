import assert from "node:assert/strict";
import { afterEach, beforeEach, test } from "node:test";
import {
  LineCurve3,
  Matrix4,
  Mesh,
  PlaneGeometry,
  TubeGeometry,
  Vector3,
} from "three";
import { PALETTE } from "../../src/scene/palette.js";
import { ai } from "../../src/scene/places/ai.js";
import { AREAS, ATLAS_SIZE } from "../../src/scene/places/atlas.js";
import { design } from "../../src/scene/places/design.js";
import { it } from "../../src/scene/places/it.js";
import { createPlaces, kit } from "../../src/scene/places/kit.js";
import { web } from "../../src/scene/places/web.js";

const PLACES = { web, ai, design, it };
/** Triangles of the shapes: `architecture.md`, section 11. */
const MOST_TRIANGLES = { web: 700, ai: 1500, design: 2000, it: 6500 };
const MOST_EXTRAS = 3;

const SPOT = { x: 10, y: 20, height: 5 };
const GOLD = PALETTE.gold;

const countTriangles = (geometry) => geometry.attributes.position.count / 3;
const valuesOf = (geometry, name) => {
  const { array, itemSize } = geometry.attributes[name];
  return Array.from({ length: array.length / itemSize }, (_, i) =>
    Array.from(array.slice(i * itemSize, (i + 1) * itemSize)),
  );
};
const middleOf = (geometry) => {
  geometry.computeBoundingBox();
  return geometry.boundingBox.getCenter(new Vector3()).toArray();
};
const close = (actual, expected) =>
  actual.forEach((value, i) =>
    assert.ok(Math.abs(value - expected[i]) < 1e-5, `${actual}, ${expected}`),
  );

for (const [name, place] of Object.entries(PLACES)) {
  test(`${name} keeps the contract of a place and its limits`, () => {
    const {
      shapes,
      extras = [],
      update,
    } = place.build({
      ...kit,
      texture: null,
    });
    const triangles = shapes.reduce((sum, s) => sum + countTriangles(s), 0);
    assert.ok(triangles <= MOST_TRIANGLES[name], `${triangles} triangles`);
    assert.ok(extras.length <= MOST_EXTRAS);
    assert.ok(!extras.length || update, "extras need update()");
    for (const shape of shapes) {
      for (const attribute of ["lies", "shown"]) {
        for (const values of valuesOf(shape, attribute)) {
          assert.ok(values.at(-2) < values.at(-1), attribute);
        }
      }
    }
    for (const { x, y, width, height, draw } of place.atlas) {
      assert.equal(typeof draw, "function");
      assert.ok(x + width <= ATLAS_SIZE && y + height <= ATLAS_SIZE);
    }
  });
}

test("no two areas of the picture overlap, and the small page is in the page", () => {
  const { smallPage, ...areas } = AREAS;
  const list = Object.entries(areas);
  for (const [nameA, a] of list) {
    for (const [nameB, b] of list) {
      if (nameA >= nameB) continue;
      const apart =
        a.x + a.width <= b.x ||
        b.x + b.width <= a.x ||
        a.y + a.height <= b.y ||
        b.y + b.height <= a.y;
      assert.ok(apart, `${nameA} and ${nameB}`);
    }
  }
  const { webPage } = AREAS;
  assert.ok(smallPage.x >= webPage.x && smallPage.y >= webPage.y);
  assert.ok(smallPage.x + smallPage.width <= webPage.x + webPage.width);
  assert.ok(smallPage.y + smallPage.height <= webPage.y + webPage.height);
});

test("a shape stands where its spot says, and the caller's stays untouched", () => {
  const plane = new PlaneGeometry(2, 4);
  const before = Array.from(plane.attributes.position.array);
  const shape = kit.solid(plane, GOLD, SPOT);
  close(middleOf(shape), [10, 5, -20]);
  assert.deepEqual(Array.from(plane.attributes.position.array), before);

  // Turned by a quarter, its width runs along the depth of the scene.
  const turned = kit.solid(plane, GOLD, { ...SPOT, turn: Math.PI / 2 });
  turned.computeBoundingBox();
  close(turned.boundingBox.getSize(new Vector3()).toArray(), [0, 4, 2]);
  // Tilted round z first, it lies on its side.
  const tilted = kit.solid(plane, GOLD, {
    ...SPOT,
    tilt: [Math.PI / 2, 0, 0],
  });
  tilted.computeBoundingBox();
  close(tilted.boundingBox.getSize(new Vector3()).toArray(), [4, 2, 0]);
});

test("a picture shows its own area, in front of the body", () => {
  const area = AREAS.paper;
  const shape = kit.picture({ width: 2, height: 3 }, area, SPOT);
  close(middleOf(shape), [10, 5, -19.88]);
  const uv = valuesOf(shape, "uv");
  const us = uv.map(([u]) => u * ATLAS_SIZE);
  const vs = uv.map(([, v]) => (1 - v) * ATLAS_SIZE);
  close(
    [Math.min(...us), Math.max(...us), Math.min(...vs), Math.max(...vs)],
    [area.x, area.x + area.width, area.y, area.y + area.height],
  );
});

test("satin, picture and light are told apart", () => {
  const plane = new PlaneGeometry(1, 1);
  const looks = [
    kit.solid(plane, GOLD, SPOT),
    kit.picture({ width: 1, height: 1 }, AREAS.paper, SPOT),
    kit.light(plane, GOLD, SPOT),
  ].map((shape) => shape.attributes.look.array[0]);
  assert.equal(new Set(looks).size, 3);
});

test("only a shape with `shown` can be cut, along its own length", () => {
  const moves = { lies: [2, 2.5], shown: [1, 1.5] };
  const picture = kit.picture(
    { width: 1, height: 1 },
    AREAS.board,
    SPOT,
    moves,
  );
  // Not the place in the atlas: from the left edge to the right one.
  const along = valuesOf(picture, "shown").map(([part]) => part);
  assert.deepEqual([...new Set(along)].sort(), [0, 1]);
  assert.deepEqual(valuesOf(picture, "shown")[0].slice(1), [1, 1.5]);
  assert.deepEqual(valuesOf(picture, "lies")[0], [2, 2.5]);

  const path = new LineCurve3(new Vector3(), new Vector3(9, 0, 0));
  const tube = kit.light(new TubeGeometry(path, 9, 0.1, 5), GOLD, SPOT, moves);
  const points = valuesOf(tube, "position");
  valuesOf(tube, "shown").forEach(([part], i) =>
    close([part * 9 + SPOT.x], [points[i][0]]),
  );

  const still = kit.solid(new PlaneGeometry(1, 1), GOLD, SPOT);
  // Uncovered since before the first position.
  for (const [part, from, to] of valuesOf(still, "shown")) {
    assert.ok(part < 0 && from < to && to < 0);
  }
  assert.ok(valuesOf(still, "lies").every(([from]) => from > 5));
});

test("a body is uncovered from its left side to its right one", () => {
  const size = { width: 3, height: 2, depth: 1, radius: 0.2 };
  const spot = { x: 0, y: 0, height: 0 };
  const body = kit.body(size, GOLD, spot, { shown: [1, 1.5] });
  const along = valuesOf(body, "shown").map(([part]) => part);
  close([Math.min(...along), Math.max(...along)], [0, 1]);
  const left = Math.min(...valuesOf(body, "position").map(([x]) => x));
  valuesOf(body, "position").forEach(([x], i) =>
    close([along[i]], [(x - left) / (-2 * left)]),
  );
});

test("a small body has far fewer triangles", () => {
  const size = { width: 3, height: 2, depth: 0.2, radius: 0.1 };
  const full = countTriangles(kit.body(size, GOLD, SPOT));
  const small = countTriangles(kit.body({ ...size, small: true }, GOLD, SPOT));
  assert.ok(small < full * 0.6, `${small} of ${full}`);
});

/** The place's extras after `update()`, with the places at full height. */
function extrasOf(place) {
  const { extras, update } = place.build({ ...kit, texture: null });
  return {
    extras,
    at: (position, time) => update({ position, time, rise: 1 }),
  };
}

test("AI: the stars have no notches where their points meet", () => {
  const stars = [];
  ai.build({
    ...kit,
    texture: null,
    light(geometry, ...rest) {
      if (geometry.type === "ShapeGeometry") stars.push(geometry);
      return kit.light(geometry, ...rest);
    },
  });
  assert.equal(stars.length, 2);
  for (const { parameters } of stars) {
    const points = parameters.shapes.getPoints(16);
    const tip = Math.max(...points.map((point) => point.length()));
    for (let i = 1; i < points.length - 1; i++) {
      // Everywhere but at the points the outline bends inwards.
      if (points[i].length() > tip * 0.999) continue;
      const before = points[i].clone().sub(points[i - 1]);
      const after = points[i + 1].clone().sub(points[i]);
      assert.ok(before.cross(after) > 0, `bends outwards at ${i}`);
    }
  }
});

test("AI: one paper flies for 1.8 s, then one glows for 2.2 s, faintly", () => {
  const { extras, at } = extrasOf(ai);
  const [loose, shine] = extras;
  let brightest = 0;
  for (let step = 0; step < 400; step++) {
    const time = step / 100;
    at(2, time);
    assert.equal(loose.visible, time < 1.8, `flies at ${time}`);
    assert.equal(shine.visible, time >= 1.8, `glows at ${time}`);
    if (shine.visible) brightest = Math.max(brightest, shine.material.opacity);
  }
  // This is what brightens the paper by 30% on the screen.
  assert.ok(Math.abs(brightest - 0.13) < 1e-3, `${brightest}`);
  for (const time of [1, 3]) {
    for (const position of [1.89, 2.11]) {
      at(position, time);
      assert.ok(!loose.visible && !shine.visible, `${position}`);
    }
  }
});

test("IT: a point of light takes about eight seconds for its link", () => {
  const { extras, at } = extrasOf(it);
  const [points] = extras;
  const matrix = new Matrix4();
  const placeOf = (index, time) => {
    at(4, time);
    points.getMatrixAt(index, matrix);
    return new Vector3().setFromMatrixPosition(matrix);
  };
  for (let index = 0; index < points.count; index++) {
    const start = placeOf(index, 0);
    let back;
    for (let time = 0.5; time < 20 && !back; time += 0.01) {
      if (placeOf(index, time).distanceTo(start) < 0.05) back = time;
    }
    assert.ok(Math.abs(back - 1 / 0.12) < 0.05, `${index}: ${back} s`);
  }
});

/** A document that only remembers what was drawn, and lends out one font. */
let drawn;
let font;
beforeEach(() => {
  drawn = [];
  globalThis.document = {
    fonts: { load: () => font },
    createElement: () => ({
      getContext: () => ({
        fillRect() {},
        save() {},
        restore() {},
        translate: (x, y) => drawn.push(`corner ${x} ${y}`),
      }),
    }),
  };
});
afterEach(() => delete globalThis.document);

function placeWithExtra() {
  const extra = new Mesh();
  const moments = [];
  return {
    extra,
    moments,
    atlas: [{ ...AREAS.paper, draw: () => drawn.push("drawn") }],
    build: ({ solid, texture }) => {
      assert.ok(texture, "the atlas, for an extra");
      return {
        shapes: [solid(new PlaneGeometry(1, 1), GOLD, SPOT)],
        extras: [extra],
        update: (moment) => moments.push(moment),
      };
    },
  };
}

test("all places become one mesh, and extras get the moment", () => {
  const one = placeWithExtra();
  const other = placeWithExtra();
  const uniforms = {};
  const places = createPlaces([one, web, other], uniforms);
  assert.deepEqual(places.extras, [one.extra, other.extra]);
  assert.ok(uniforms.atlas.value);
  const alone = web
    .build(kit)
    .shapes.reduce((sum, shape) => sum + countTriangles(shape), 0);
  assert.equal(countTriangles(places.mesh.geometry), alone + 4);

  const moment = { position: 2, time: 3, rise: 1 };
  places.moveExtras(moment);
  assert.deepEqual([one.moments, other.moments], [[moment], [moment]]);
});

test("the picture is drawn once the font is there, each area in its corner", async () => {
  let arrive;
  font = new Promise((done) => (arrive = done));
  const drawing = createPlaces([placeWithExtra()], {}).drawPictures();
  await new Promise(setImmediate);
  assert.deepEqual(drawn, []);
  arrive();
  await drawing;
  assert.deepEqual(drawn, ["corner 874 656", "drawn"]);
});

test("without the font the picture is drawn all the same", async (t) => {
  font = Promise.reject(new Error("no font"));
  await createPlaces([placeWithExtra()], {}).drawPictures();
  assert.equal(drawn.length, 2);

  t.mock.timers.enable({ apis: ["setTimeout"] });
  font = new Promise(() => {});
  const drawing = createPlaces([placeWithExtra()], {}).drawPictures();
  t.mock.timers.tick(1999);
  await new Promise(setImmediate);
  assert.equal(drawn.length, 2);
  t.mock.timers.tick(1);
  await drawing;
  assert.equal(drawn.length, 4);
});
