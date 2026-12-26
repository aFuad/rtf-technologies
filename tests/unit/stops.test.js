import assert from "node:assert/strict";
import { test } from "node:test";
import {
  CAMERA_SET_NAMES,
  cameraAt,
  cameraSet,
  keepPlace,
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
const PLACES = [0, 2.5, 4.5, 6.25, 8.25, 10.5].map((top) => ({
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
    [3.8, 1.5],
    [4.3, 2],
    [10.3, 5],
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
