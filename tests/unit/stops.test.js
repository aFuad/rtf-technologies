import assert from "node:assert/strict";
import { test } from "node:test";
import {
  CAMERA_SET_NAMES,
  arrivalAt,
  cameraAt,
  cameraSet,
  FLIGHT_LENGTHS,
  keepPlace,
  placeAt,
  progressAt,
} from "../../src/stops.js";
import { windowKind } from "../../src/window-kind.js";

const close = (actual, expected, message, within = 1e-6) =>
  actual.forEach((value, index) =>
    assert.ok(
      Math.abs(value - expected[index]) < within,
      `${message}: ${actual} instead of ${expected}`,
    ),
  );
const viewOf = (width, height, more = {}) => ({
  width,
  height,
  ...windowKind(width, height),
  ...more,
});
/** The unit vector from the camera to the point it looks at. */
const direction = ({ at, look }) => {
  const ray = look.map((value, index) => value - at[index]);
  return ray.map((value) => value / Math.hypot(...ray));
};

test("the camera stands exactly on the designer's rows", () => {
  const wide = viewOf(1440, 900);
  const tall = viewOf(360, 640);
  const rows = [
    [0, wide, [48, -96, 226], [48, 46, 0], 27, [-0.165, 0.005]],
    [0.45, wide, [45, -92, 70], [44, 20, 0], 36, [-0.05, 0]],
    [1, wide, [45.5, -1, 2.6], [62.6, 26, 5], 38, [-0.155, -0.06]],
    [5, wide, [50, 49.4, 304], [50, 50, 0], 26, [-0.2, -0.035]],
    [0, tall, [48, -100, 232], [49, 46, 0], 50, [0, 0.13]],
    [1, tall, [40.5, -9, 2.8], [63.6, 26, 4.9], 50, [0, 0.125]],
    [4.5, tall, [52, -4, 120], [50, 50, 0], 54, [0, 0.07]],
  ];
  for (const [position, view, at, look, fov, shift] of rows) {
    const camera = cameraAt(position, view);
    close(camera.at, at, `at ${position}`);
    close(direction(camera), direction({ at, look }), `direction ${position}`);
    close([camera.fov, ...camera.shift], [fov, ...shift], `lens ${position}`);
  }
});

test("the camera path has no jumps", () => {
  for (const cameraSetName of CAMERA_SET_NAMES) {
    const view = { ...viewOf(1440, 900), cameraSet: cameraSetName };
    let before = cameraAt(0, view);
    for (let step = 1; step <= 5000; step++) {
      const now = cameraAt(step / 1000, view);
      const moved = Math.hypot(...now.at.map((v, i) => v - before.at[i]));
      assert.ok(
        moved < 1.2,
        `${cameraSetName} moved ${moved} at ${step / 1000}`,
      );
      before = now;
    }
  }
});

test("the logo arrives upright", () => {
  for (const [view, limit] of [
    [viewOf(1440, 900), 0.5],
    [viewOf(390, 844), 2.5],
  ]) {
    for (let position = 4.5; position <= 5; position += 0.01) {
      const { at, look } = cameraAt(position, view);
      const lean = Math.atan2(look[0] - at[0], look[1] - at[1]);
      assert.ok(Math.abs((lean * 180) / Math.PI) <= limit, `${position}`);
    }
  }
});

test("window kinds change the cameras as in the specification", () => {
  const opening = (width, height, more) => {
    const { at, shift } = cameraAt(0, viewOf(width, height, more));
    return [...at, ...shift];
  };
  close(opening(1280, 699), [48, -104, 255.38, -0.165, -0.05], "under 700");
  close(
    opening(1440, 900, { note: true }),
    [48, -104, 255.38, -0.165, -0.05],
    "note",
  );
  close(opening(844, 390), [48, -104, 289.28, -0.165, -0.05], "low");
  close(opening(640, 360), [48, -104, 289.28, -0.21, -0.05], "low, narrow");
  close(opening(1280, 1024), [48, -96, 226, -0.165, -0.05], "nearly square");
  close(opening(320, 520), [48, -116, 268, 0, 0.11], "short");
  close(
    opening(320, 520, { note: true }),
    [48, -116, 268, 0, 0.085],
    "short, note",
  );
  close(cameraAt(1, viewOf(320, 520)).shift, [0, 0.13], "short, service");
  close(
    cameraAt(5, viewOf(360, 640, { note: true })).shift,
    [0, 0.135],
    "contact, note",
  );
});

test("nearly square windows are framed like wider ones", () => {
  const tan = (fov) => Math.tan((fov * Math.PI) / 360);
  const at = (more) => cameraAt(0, viewOf(1280, 1024, more)).fov;
  close([tan(at()) / tan(27)], [(1.7 * 1024) / 1280], "lens");
  close([tan(at({ top: 24 })) / tan(27)], [(1.7 * 1000) / 1280], "lens, top");
  const low = cameraAt(1, viewOf(600, 490)).fov;
  close([tan(low) / tan(38)], [(2.2 * 490) / 600], "lens, low");
});

test("the camera set changes exactly at the limits", () => {
  const cases = [
    [1280, 699, "wide-higher"],
    [1280, 700, "wide"],
    [1280, 700, "wide-higher", true],
    [699, 400, "wide-highest-narrow"],
    [700, 400, "wide-highest"],
    [700, 400, "wide-highest", true],
    [699, 490, "low-nearly-square-narrow"],
    [700, 490, "low-nearly-square"],
    [700, 490, "low-nearly-square", true],
    [1000, 699, "wide-nearly-square"],
    [1000, 700, "wide-nearly-square"],
    [1000, 800, "wide-nearly-square", true],
    [699, 700, "tall"],
    [699, 600, "tall"],
    [699, 599, "tall-short"],
    [390, 844, "tall-note", true],
    [320, 520, "tall-short-note", true],
    [320, 256, "tall-short"],
  ];
  for (const [width, height, expected, note = false] of cases) {
    assert.equal(
      cameraSet(viewOf(width, height, { note })),
      expected,
      `${width} x ${height}${note ? " with the note" : ""}`,
    );
  }
});

test("a camera set decided earlier wins", () => {
  const view = viewOf(705, 400);
  assert.equal(cameraSet(view), "wide-highest");
  const { shift } = cameraAt(0, { ...view, cameraSet: "wide-highest-narrow" });
  close(shift, [-0.21, -0.05], "shift");
});

// The whole visit with six sections of one window each.
const PLACES = [0, 2.5, 4.75, 6.5, 8.5, 10.75].map((top) => ({
  top,
  height: 1,
}));

test("scrolling becomes progress", () => {
  const cases = [
    [-0.3, 0],
    [0, 0],
    [1.15, 0.5], // the descent begins with the first scroll
    [2.3, 1], // and arrives 0.2 before the section
    [3.3, 1], // the camera rests for one window
    [3.925, 1.5],
    [4.55, 2],
    [10.55, 5],
    [99, 5],
  ];
  for (const [scrolled, progress] of cases) {
    close([progressAt(scrolled, PLACES)], [progress], `at ${scrolled}`);
  }
});

test("a longer text holds the camera until its end", () => {
  const places = [
    { top: 0, height: 1 },
    { top: 2.5, height: 1.4 },
    { top: 4.9, height: 1 },
  ];
  assert.equal(progressAt(3.69, places), 1);
  assert.ok(progressAt(3.8, places) > 1);
});

test("in the trial the path ends at the web place", () => {
  assert.equal(progressAt(3.5, PLACES.slice(0, 2)), 1);
});

test("a short page has no flights", () => {
  const places = [0, 1].map((top) => ({ top, height: 1 }));
  assert.equal(progressAt(1, places), 1);
});

test("the flights are as long as in motion.md", () => {
  const tops = [0];
  for (const length of FLIGHT_LENGTHS) tops.push(tops.at(-1) + 1 + length);
  assert.deepEqual(
    tops,
    PLACES.map(({ top }) => top),
  );
});

test("resizing and turning keep the section", () => {
  const before = [
    { top: 0, height: 1 },
    { top: 2.5, height: 1 },
    { top: 3.5, height: 1 },
  ];
  const after = [
    { top: 0, height: 1.2 },
    { top: 2.7, height: 1.5 },
    { top: 4.2, height: 1 },
  ];
  assert.equal(keepPlace(0, before, after, true), 0);
  assert.equal(keepPlace(2.5, before, after, true), 2.7);
  close([keepPlace(2.7, before, after, true)], [3], "inside a section");
  assert.equal(keepPlace(3.5, before, after, true), 4.2);
  // A flight leads to the web place. Turning ends it there.
  assert.equal(keepPlace(1.25, before, after, true), 2.7);
  // While a computer window is dragged, the same part of it stays.
  close([keepPlace(1.25, before, after, false)], [1.45], "half of the flight");
});

// IT, "where to start", the climb with the idea in words, contact.
const CLIMB = [
  { top: 0, height: 1 },
  { top: 1, height: 0.6 },
  { top: 2.1, height: 0.4, inFlight: true },
  { top: 2.85, height: 1 },
];

test("US-13/AC-5: in the climb the place is the idea while it can be seen", () => {
  const cases = [
    [0, 0],
    [0.4, 0],
    [0.6, 1],
    [1.09, 1], // the middle is still in "where to start"
    [1.11, 2], // the idea comes in below
    [1.7, 2], // in the middle of the window
    [2.3, 2], // the middle is below it, but it can still be seen
    [2.36, 3], // the middle has reached the contact section
    [9, 3],
  ];
  for (const [scrolled, expected] of cases) {
    assert.equal(placeAt(scrolled, CLIMB), expected, `at ${scrolled}`);
  }
  // Out of view above or below, the climb leads to the contact section.
  const long = CLIMB.with(2, { top: 3, height: 0.4, inFlight: true }).with(3, {
    top: 5,
    height: 1,
  });
  assert.equal(placeAt(1.5, long), 3);
  assert.equal(placeAt(2.1, long), 2);
  assert.equal(placeAt(3.39, long), 2);
  assert.equal(placeAt(3.41, long), 3);
});

test("US-13/AC-5: a text that is just coming in is still in view after turning", () => {
  // The text stands at the bottom of a section one window high. On its side,
  // 844 x 390, it takes most of the window, upright only its lower part.
  const places = [0, 1, 2, 3].map((top) => ({ top, height: 1 }));
  const side = { from: 0.3, to: 0.94 };
  const upright = { from: 0.58, to: 0.88 };
  const showsText = (scrolled, { top }, { from, to }, lowest) =>
    top + from < scrolled + lowest && top + to > scrolled + 0.1;
  for (const [old, now] of [
    [side, upright],
    [upright, side],
  ]) {
    for (let scrolled = 0.5; scrolled < 3; scrolled += 0.01) {
      const section = places[placeAt(scrolled, places)];
      if (!showsText(scrolled, section, old, 0.94)) continue;
      const kept = keepPlace(scrolled, places, places, true);
      assert.equal(places[placeAt(kept, places)], section);
      assert.ok(showsText(kept, section, now, 0.88), `${scrolled}: ${kept}`);
    }
  }
  assert.equal(keepPlace(1.6, places, places, true), 2);
  // A dragged window has not turned: the same part of the section stays.
  close([keepPlace(1.6, places, places, false)], [1.6], "dragged");
});

test("on the short page the idea is a section like the others", () => {
  const places = [0, 1, 2].map((top) => ({ top, height: 1 }));
  assert.deepEqual(
    [0.4, 0.6, 1.4, 1.6].map((scrolled) => placeAt(scrolled, places)),
    [0, 1, 1, 2],
  );
  assert.equal(arrivalAt(places[1]), 1);
});

test("US-13/AC-5: turning in the climb leads to the idea, in the middle", () => {
  const after = [
    { top: 0, height: 1.3 },
    { top: 1.3, height: 0.9 },
    { top: 2.5, height: 0.6, inFlight: true },
    { top: 3.45, height: 1 },
  ];
  close([arrivalAt(after[2])], [2.3], "in the middle");
  for (const scrolled of [1.11, 1.7, 2.3]) {
    close([keepPlace(scrolled, CLIMB, after, true)], [2.3], `at ${scrolled}`);
  }
  // The contact section is coming in: it arrives in full.
  close([keepPlace(2.36, CLIMB, after, true)], [3.45], "contact");
  assert.equal(keepPlace(1, CLIMB, after, true), 1.3);

  // A dragged window: no jump at any place, and nothing goes backwards.
  let last = keepPlace(1.1, CLIMB, after, false);
  for (let scrolled = 1.101; scrolled < 2.35; scrolled += 0.001) {
    const now = keepPlace(scrolled, CLIMB, after, false);
    assert.ok(now >= last && now - last < 0.003, `${scrolled}: ${now - last}`);
    last = now;
  }
  close([keepPlace(1.8, CLIMB, after, false)], [2.3], "half of the idea");
});

test("under a notice, turning at the very top leaves the notice in view", () => {
  // The notice stands above the page, so the first section begins below 0.
  const before = [
    { top: 0.115, height: 1 },
    { top: 2.6, height: 1 },
  ];
  const after = [
    { top: 0.115, height: 1.3 },
    { top: 2.8, height: 1.2 },
  ];
  assert.ok(keepPlace(0, before, after, true) <= 0);
  assert.ok(keepPlace(0, after, before, true) < 0.03);
});
