/**
 * The pace table: how position runs through a flight, so that the picture never
 * whips past (`motion.md`, section 3a). Calculated from `cameraAt()`, once wide
 * and once tall; a changed camera row changes the pace by itself. The build
 * packs it into `scene.js` as `PACE_TABLES`.
 *
 * *Degrees of movement*: how far the camera turns, combined with how far the
 * ground slides past, where one window height of sliding counts as 40 degrees.
 *
 * @typedef {object} PaceTable
 * @property {number[]} totals degrees of movement of each flight
 * @property {number[][]} shares for each flight, the share of its movement (0 to
 *   1) that is done after equal steps of position
 */
import { cameraAt, FLIGHT_LENGTHS } from "../src/stops.js";

/** Steps in the table, and finer steps in between for the calculation. */
const STEPS = 100;
const FINER = 4;
const SLIDE_DEGREES = 40;
/** Points of the picture in each direction, and how far their ground may lie. */
const GRID = 11;
const FARTHEST = 900;
const DEGREES = 180 / Math.PI;

const dot = (a, b) => a.reduce((sum, value, i) => sum + value * b[i], 0);

/** A camera with its axes, for a picture `width` window heights wide. */
function poseAt(position, view) {
  const { at, look, fov, shift } = cameraAt(position, view);
  const ray = look.map((value, i) => value - at[i]);
  const forward = ray.map((value) => value / Math.hypot(...ray));
  const flat = Math.hypot(forward[0], forward[1]);
  const right = [forward[1] / flat, -forward[0] / flat, 0];
  const up = [
    right[1] * forward[2],
    -right[0] * forward[2],
    right[0] * forward[1] - right[1] * forward[0],
  ];
  const zoom = 1 / Math.tan((fov * Math.PI) / 360);
  return { at, forward, right, up, zoom, shift };
}

/** Where a point of the ground stands in the picture, in window heights. */
function project({ at, forward, right, up, zoom, shift }, ground, width) {
  const ray = [ground[0] - at[0], ground[1] - at[1], -at[2]];
  const depth = dot(ray, forward);
  if (depth <= 0) return undefined;
  return [
    ((dot(ray, right) / depth) * zoom) / 2 - shift[0] * width,
    ((-dot(ray, up) / depth) * zoom) / 2 - shift[1],
  ];
}

/** Degrees of movement between two camera states close to each other. */
function movement(before, after, width) {
  const turn =
    Math.acos(Math.min(1, dot(before.forward, after.forward))) * DEGREES;
  const slides = [];
  for (let column = 0; column < GRID; column++) {
    for (let row = 0; row < GRID; row++) {
      const x = (((column + 0.5) / GRID) * 2 - 1) * (width / before.zoom);
      const y = (((row + 0.5) / GRID) * 2 - 1) / before.zoom;
      const ray = before.forward.map(
        (value, i) => value + before.right[i] * x + before.up[i] * y,
      );
      if (ray[2] >= -1e-3) continue; // sky
      const far = -before.at[2] / ray[2];
      if (far > FARTHEST) continue;
      const ground = [before.at[0] + ray[0] * far, before.at[1] + ray[1] * far];
      const from = project(before, ground, width);
      const to = project(after, ground, width);
      if (from && to) slides.push(Math.hypot(to[0] - from[0], to[1] - from[1]));
    }
  }
  slides.sort((a, b) => a - b);
  const slide = slides[Math.floor(slides.length / 2)] ?? 0;
  return Math.hypot(turn, SLIDE_DEGREES * slide);
}

/** @returns {PaceTable} */
function tableFor(cameraSet, width) {
  const view = { width, height: 1, cameraSet };
  const totals = [];
  const shares = [];
  FLIGHT_LENGTHS.forEach((_, flight) => {
    const done = [0];
    let sum = 0;
    let before = poseAt(flight, view);
    for (let step = 1; step <= STEPS * FINER; step++) {
      const after = poseAt(flight + step / (STEPS * FINER), view);
      sum += movement(before, after, width);
      before = after;
      if (step % FINER === 0) done.push(sum);
    }
    totals.push(+sum.toFixed(2));
    shares.push(done.map((value) => +(value / sum).toFixed(5)));
  });
  return { totals, shares };
}

/** @returns {{ wide: PaceTable, tall: PaceTable }} */
export function calculatePace() {
  return { wide: tableFor("wide", 1.6), tall: tableFor("tall", 0.462) };
}
