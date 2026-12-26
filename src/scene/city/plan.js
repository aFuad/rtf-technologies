/**
 * From the Founder's mark to blocks, buildings and heights. Numbers only, no
 * drawing. Plan coordinates: 100 x 100, x to the right, y up the avenue.
 *
 * @typedef {[number, number]} Point
 * @typedef {object} Building
 * @property {Point[]} outline convex, anticlockwise
 * @property {number} from height at which it begins: 0, or the roof below it
 * @property {number} height height of its roof
 * @property {number} id 0 to 1, makes its windows and roof a little different
 * @property {number} style one of `STYLE`
 * @property {boolean} [open] without a roof
 */
import { bowlPoints } from "../../logo/mark.js";

/** The T's stem: half as wide as `halfWidth - narrows * y`. */
export const AVENUE = { x: 42.5, halfWidth: 17.5, narrows: 0.2 };
/** The T's crossbar, a square where the avenue ends. */
export const BAR = { y: 65, halfHeight: 5, halfWidth: 22.5, bottom: 60 };

/** Parts of the bowl. More would not show at the opening's distance. */
export const BOWL_STEPS = 30;

/**
 * How walls look: 0 to 2 are plain ones with windows of different sizes, the
 * others are described in `baku.js`. The last two stand on the hill.
 */
export const STYLE = { house: 3, wall: 4, dome: 5, hillside: 6, derrick: 7 };

const BLOCKS = 17;
const PITCH = 100 / BLOCKS;
/** Half a street, and half a passage between buildings of one block. */
const STREET = 0.42;
const PASSAGE = 0.17;

/** Just below the point where bowl and leg meet, and the avenue's edge there. */
const LEG_TOP = 30.3;
const EDGE_AT_LEG = AVENUE.x + AVENUE.halfWidth - AVENUE.narrows * LEG_TOP;

/** The mark cut into convex pieces. */
export const PIECES = [
  [[0, 0], [25, 0], [37, 60], [0, 60]], // prettier-ignore
  [[0, 60], [20, 60], [20, 70], [0, 70]], // prettier-ignore
  [[0, 70], [65, 70], [65, 100], [0, 100]], // prettier-ignore
  [...bowlPoints(BOWL_STEPS), [65, LEG_TOP]],
  [[48, 60], [EDGE_AT_LEG, LEG_TOP], [65, LEG_TOP], [65, 60]], // prettier-ignore
  [[EDGE_AT_LEG, LEG_TOP], [60, 0], [100, 0], [69.7, LEG_TOP]], // prettier-ignore
];

/**
 * Plots kept low, so that each place can be seen: x and y from, x and y to,
 * height.
 */
const LOW_PLOTS = [
  [19, 49, 38, 61, 0.55],
  [56, 50, 66, 61, 0.6],
  [47.5, 43, 57, 62, 0.6],
  [54, -1, 82, 27, 0.55],
  [53, 25, 78, 33, 0.5],
  [18, 30, 37, 49, 0.5],
  [8, 34, 22, 58, 1.2],
  [21, 70, 66, 77.5, 0.45],
  [70, 48, 90, 64, 0.7],
  [63, 34, 80, 56, 1.5],
  // Behind the front of the design board, and lower than its lower edge.
  [35, 77.5, 55, 79.6, 0.17],
];

/** Limestone houses: how far from the avenue, and how high at most. */
const STONE_FRONTS = 6.5;
const STONE_HEIGHTS = [3, 3.85];
/** The share of them elsewhere. */
const STONE_SHARE = 0.22;

/** How a block is divided, with the share of blocks up to which it applies. */
const DIVISIONS = [
  [0.3, [[0, 0, 1, 1]]],
  [0.62, [[0, 0, 0.5, 1], [0.5, 0, 1, 1]]], // prettier-ignore
  [0.8, [[0, 0, 1, 0.5], [0, 0.5, 1, 1]]], // prettier-ignore
  [1, [[0, 0, 0.5, 0.5], [0.5, 0, 1, 0.5], [0, 0.5, 0.5, 1], [0.5, 0.5, 1, 1]]], // prettier-ignore
];

/**
 * The same "random" numbers on every device.
 * @param {number} seed
 * @returns {() => number} 0 to 1
 */
export function randomFrom(seed) {
  let state = seed;
  return () => {
    state = (state * 16807) % 2147483647;
    return state / 2147483647;
  };
}

/** Positive if anticlockwise. */
export function areaOf(polygon) {
  return (
    polygon.reduce((sum, [x, y], index) => {
      const next = polygon[(index + 1) % polygon.length];
      return sum + x * next[1] - next[0] * y;
    }, 0) / 2
  );
}

const anticlockwise = (polygon) =>
  areaOf(polygon) < 0 ? [...polygon].reverse() : polygon;

/** @param {Point[]} polygon @returns {Point} */
export function centreOf(polygon) {
  const sum = (axis) => polygon.reduce((all, point) => all + point[axis], 0);
  return [sum(0) / polygon.length, sum(1) / polygon.length];
}

/** The part of a convex polygon where `nx * x + ny * y >= limit`. */
function cut(polygon, nx, ny, limit) {
  const kept = [];
  polygon.forEach((a, index) => {
    const b = polygon[(index + 1) % polygon.length];
    const before = a[0] * nx + a[1] * ny - limit;
    const after = b[0] * nx + b[1] * ny - limit;
    if (before >= 0) kept.push(a);
    if (before >= 0 !== after >= 0) {
      const part = before / (before - after);
      kept.push([a[0] + (b[0] - a[0]) * part, a[1] + (b[1] - a[1]) * part]);
    }
  });
  return kept;
}

function cutToBox(polygon, left, bottom, right, top) {
  const sides = [
    [1, 0, left],
    [-1, 0, -right],
    [0, 1, bottom],
    [0, -1, -top],
  ];
  return sides.reduce((rest, side) => cut(rest, ...side), polygon);
}

/** The part of a piece of the mark inside a box, anticlockwise. */
export const cutToPlot = (piece, ...box) =>
  anticlockwise(cutToBox(piece, ...box));

/**
 * A convex polygon, smaller by `margin` on every side.
 * @param {Point[]} polygon anticlockwise
 * @param {number} margin
 * @returns {Point[]} empty if nothing is left
 */
export function inset(polygon, margin) {
  return polygon.reduce((rest, a, index) => {
    const b = polygon[(index + 1) % polygon.length];
    const length = Math.hypot(b[0] - a[0], b[1] - a[1]);
    if (length < 1e-4) return rest;
    const nx = (a[1] - b[1]) / length;
    const ny = (b[0] - a[0]) / length;
    return cut(rest, nx, ny, a[0] * nx + a[1] * ny + margin);
  }, polygon);
}

/**
 * Ids are whole parts of this. The shader rounds to them, because what reaches
 * it differs a little from pixel to pixel, and a window would sparkle.
 */
export const ID_STEPS = 65536;

function lowPlotAt([x, y]) {
  return LOW_PLOTS.find(
    ([left, bottom, right, top]) =>
      x > left && x < right && y > bottom && y < top,
  )?.[4];
}

/** From the avenue's edge to a point beside its stem. */
const fromAvenue = ([x, y]) =>
  Math.abs(x - AVENUE.x) - (AVENUE.halfWidth - AVENUE.narrows * y);

/** Right of the avenue, where `baku.js` builds. */
export function inOldQuarter([x, y]) {
  return x > 49 && x <= 78 && y < 47 && fromAvenue([x, y]) > 0;
}

/** Whether a point lies along the R's outer edge, which stays low and clear. */
function alongTheEdge([x, y]) {
  return y > 93 || x < 4 || (x > 65 && Math.hypot(x - 65, y - 65) > 28);
}

/** Between IT and the bay, low so that the water shows behind them. */
const beforeTheBay = ([x, y]) => x > 68 && y > 44;

/** @returns {Building[]} */
export function planCity() {
  const buildings = [];
  for (const piece of PIECES) {
    for (let column = 0; column < BLOCKS; column++) {
      for (let row = 0; row < BLOCKS; row++) {
        buildings.push(...planBlock(piece, column, row));
      }
    }
  }
  return buildings;
}

function planBlock(piece, column, row) {
  const random = randomFrom(
    ((column * 7919 + row * 104729 + 13) % 2147483646) + 1,
  );
  // The first two numbers of neighbouring blocks are too much alike.
  random();
  random();
  const kind = random();
  const [, plots] = DIVISIONS.find(([share]) => kind < share);
  const x = column * PITCH;
  const y = row * PITCH;
  const buildings = [];

  for (const [left, bottom, right, top] of plots) {
    const [tallness, chance] = [random(), random()];
    const id = Math.round(random() * ID_STEPS) / ID_STEPS;
    const box = [
      x + left * PITCH,
      y + bottom * PITCH,
      x + right * PITCH,
      y + top * PITCH,
    ];
    const plot = cutToPlot(piece, ...box);
    const outline = cutToBox(
      plot,
      box[0] + (left > 0 ? PASSAGE : STREET),
      box[1] + (bottom > 0 ? PASSAGE : STREET),
      box[2] - (right < 1 ? PASSAGE : STREET),
      box[3] - (top < 1 ? PASSAGE : STREET),
    );
    if (outline.length < 3 || areaOf(outline) < 0.12) continue;

    const share = (right - left) * (top - bottom);
    const large = share > 0.3;
    const centre = centreOf(outline);
    if (inOldQuarter(centre)) continue;
    let height =
      (1.9 + tallness * 3.4) * (share > 0.6 ? 1.25 : large ? 1.05 : 0.85);
    if (chance > 0.9 && large) height *= 1.75;
    // Cut off by the mark's edge.
    if (areaOf(outline) < share * PITCH * PITCH * 0.42) {
      height = Math.min(height, 1.6 + tallness);
    }
    if (alongTheEdge(centre)) height = Math.min(height, 1.5 + tallness * 0.5);
    if (beforeTheBay(centre)) height = Math.min(height, 1.5 + tallness * 0.9);
    const low = lowPlotAt(centre);
    if (low) height = low * (0.7 + 0.6 * tallness);

    let style = Math.floor(chance * 37) % 3;
    const onTheAvenue =
      centre[1] < BAR.bottom && fromAvenue(centre) < STONE_FRONTS;
    if (!low && (onTheAvenue || id < STONE_SHARE)) {
      style = STYLE.house;
      height = Math.min(height, STONE_HEIGHTS[tallness > 0.5 ? 1 : 0]);
    }
    buildings.push({ outline, from: 0, height, id, style });
    if (height > 5.2 && large) {
      const storey = inset(outline, 0.55);
      if (storey.length > 2) {
        const roof = height + 0.7 + tallness;
        buildings.push({
          outline: storey,
          from: height,
          height: roof,
          id,
          style: 1,
        });
      }
    }
  }
  return buildings;
}
