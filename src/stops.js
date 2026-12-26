/**
 * The visit in numbers: camera path, lengths of the flights, and the way from
 * scrolling to a position. Shared by the 3D, the page and the build.
 *
 * Position: 0 opening, 1 web, 2 AI, 3 design, 4 IT, 5 contact.
 *
 * @typedef {object} View What the camera needs to know about the window.
 * @property {number} width width of the picture in pixels
 * @property {number} height the small window height in pixels, with `top`
 * @property {number} [top] visible height of what stands above the page
 * @property {import("./window-kind.js").WindowKind} kind
 * @property {boolean} nearlySquare
 * @property {boolean} [note] the language review note is shown
 * @property {CameraSet} [cameraSet] decided together with `kind`; calculated
 *   from the other values when missing
 *
 * @typedef {"wide" | "wide-higher" | "wide-highest" | "wide-highest-narrow"
 *   | "wide-nearly-square" | "low-nearly-square" | "low-nearly-square-narrow"
 *   | "tall" | "tall-note" | "tall-short" | "tall-short-note"} CameraSet
 *
 * @typedef {object} Camera Plan coordinates: x right, y up the avenue, height.
 * @property {[number, number, number]} at
 * @property {[number, number, number]} look
 * @property {number} fov vertical angle in degrees
 * @property {[number, number]} shift how far the picture moves, as parts of the
 *   width and height of the city's space (three.js `setViewOffset`)
 */

import { isTall } from "./window-kind.js";

/** Length of the flight that leaves each position, in small window heights. */
export const FLIGHT_LENGTHS = [1.5, 1.25, 0.75, 1, 1.25];

/** The camera arrives this much before a section's place, and leaves so much earlier. */
export const HOLD_BEFORE = 0.2;

// position, at, look, lens, shift: the table in `ux-spec.md`, section 3
const WIDE = [
  [0, [48, -96, 226], [48, 46, 0], 27, [-0.165, 0.005]],
  [0.45, [45, -92, 70], [44, 20, 0], 36, [-0.05, 0]],
  [0.75, [44, -34, 14], [46, 22, 3], 40, [-0.05, -0.04]],
  [1, [45.5, -1, 2.6], [62.6, 26, 5], 38, [-0.155, -0.06]],
  [1.5, [43.5, 18, 2.4], [40, 50, 5], 44, [-0.04, -0.06]],
  [2, [48, 23.5, 2.7], [29.2, 46.8, 5.4], 42, [-0.13, -0.05]],
  [2.5, [44, 34, 2.4], [42.5, 74, 6], 46, [-0.05, -0.06]],
  [3, [43.6, 41.5, 2.3], [43.6, 76, 8.6], 43, [-0.185, -0.03]],
  [3.5, [47, 44, 14], [62, 74, 6], 46, [-0.08, -0.03]],
  [4, [57, 26, 12.5], [80.5, 62, 7], 37, [-0.18, -0.025]],
  [4.5, [52, -4, 120], [52, 48, 0], 38, [-0.1, 0]],
  [5, [50, 49.4, 304], [50, 50, 0], 26, [-0.2, -0.035]],
];
const TALL = [
  [0, [48, -100, 232], [49, 46, 0], 50, [0, 0.13]],
  [0.45, [45, -92, 70], [44, 20, 0], 52, [0, 0.1]],
  [0.75, [44, -34, 14], [48, 22, 3], 54, [0, 0.08]],
  [1, [40.5, -9, 2.8], [63.6, 26, 4.9], 50, [0, 0.125]],
  [1.5, [50, -4, 2.7], [44, 50, 5], 60, [0, 0.1]],
  [2, [58.5, 2, 3], [28.6, 46.6, 5.6], 50, [0, 0.125]],
  [2.5, [50, 14, 2.6], [40, 74, 6], 60, [0, 0.1]],
  [3, [42.6, 24, 2.6], [43.3, 76, 8.4], 55, [0, 0.125]],
  [3.5, [47, 27, 13], [62, 74, 6], 58, [0, 0.1]],
  [4, [52, 22, 17], [80, 62, 7.5], 54, [0, 0.13]],
  [4.5, [52, -4, 120], [50, 50, 0], 54, [0, 0.07]],
  [5, [50, 49.4, 318], [50, 50, 0], 50, [0, 0.15]],
];

/** The table's rows with other cameras at the opening and the contact. */
function withEnds(rows, opening, contact, serviceShift) {
  return rows.map((row) => {
    const [position, at, look, lens, shift] = row;
    const end = position === 0 ? opening : position === 5 ? contact : null;
    if (end) {
      return [position, end.at ?? at, look, lens, end.shift ?? shift];
    }
    return position >= 1 && serviceShift
      ? [position, at, look, lens, serviceShift]
      : row;
  });
}

/** Desktop rows with the camera higher over the opening and the contact. */
function higher(factor, openingX = -0.165, contactX = -0.2) {
  return withEnds(
    WIDE,
    { at: [48, -104, 226 * factor], shift: [openingX, -0.05] },
    { at: [50, 49.4, 304 * factor], shift: [contactX, -0.05] },
  );
}

/** The lens is widened until the picture is framed as in a window this wide. */
const DESKTOP_SQUARE = 1.7;
const LOW_SQUARE = 2.2;

/** @type {Record<CameraSet, { rows: any[], framedAs?: number }>} */
const CAMERA_SETS = {
  wide: { rows: WIDE },
  "wide-higher": { rows: higher(1.13) },
  "wide-highest": { rows: higher(1.28) },
  "wide-highest-narrow": { rows: higher(1.28, -0.21, -0.21) },
  "wide-nearly-square": {
    rows: withEnds(WIDE, { shift: [-0.165, -0.05] }, { shift: [-0.2, -0.05] }),
    framedAs: DESKTOP_SQUARE,
  },
  "low-nearly-square": {
    rows: withEnds(WIDE, { shift: [-0.165, -0.05] }, { shift: [-0.2, -0.05] }),
    framedAs: LOW_SQUARE,
  },
  "low-nearly-square-narrow": {
    rows: withEnds(WIDE, { shift: [-0.21, -0.05] }, { shift: [-0.21, -0.05] }),
    framedAs: LOW_SQUARE,
  },
  tall: { rows: TALL },
  "tall-note": { rows: withEnds(TALL, {}, { shift: [0, 0.135] }) },
  "tall-short": {
    rows: withEnds(
      TALL,
      { at: [48, -116, 268], shift: [0, 0.11] },
      { at: [50, 49.4, 380], shift: [0, 0.125] },
      [0, 0.13],
    ),
  },
  "tall-short-note": {
    rows: withEnds(
      TALL,
      { at: [48, -116, 268], shift: [0, 0.085] },
      { at: [50, 49.4, 380], shift: [0, 0.095] },
      [0, 0.13],
    ),
  },
};

/** Every camera set, for the build and the still pictures. */
export const CAMERA_SET_NAMES = /** @type {CameraSet[]} */ (
  Object.keys(CAMERA_SETS)
);

/**
 * How wide, in window heights, a nearly square window is framed as.
 * @param {CameraSet} name
 * @returns {number | undefined}
 */
export function framedAs(name) {
  return CAMERA_SETS[name].framedAs;
}

/**
 * The cameras for a window: the changes under "Window kinds" in `ux-spec.md`.
 * @param {Pick<View, "width" | "height" | "kind" | "nearlySquare" | "note">} view
 * @returns {CameraSet}
 */
export function cameraSet({ width, height, kind, nearlySquare, note }) {
  if (isTall(kind)) {
    const short = kind === "phone" ? "tall" : "tall-short";
    return note ? `${short}-note` : short;
  }
  const narrow = width < 700;
  if (kind === "low") {
    if (nearlySquare) {
      return narrow ? "low-nearly-square-narrow" : "low-nearly-square";
    }
    return narrow ? "wide-highest-narrow" : "wide-highest";
  }
  if (nearlySquare) return "wide-nearly-square";
  return height < 700 || note ? "wide-higher" : "wide";
}

const heading = ([, at, look]) => Math.atan2(look[0] - at[0], look[1] - at[1]);
const upwardAngle = ([, at, look]) =>
  Math.atan2(look[2] - at[2], Math.hypot(look[0] - at[0], look[1] - at[1]));

function hermite(from, to, startSlope, endSlope, u) {
  const u2 = u * u;
  const u3 = u2 * u;
  return (
    (2 * u3 - 3 * u2 + 1) * from +
    (u3 - 2 * u2 + u) * startSlope +
    (-2 * u3 + 3 * u2) * to +
    (u3 - u2) * endSlope
  );
}

/** Smooth through the rows, at rest on whole numbers. */
function smooth([before, from, to, after], u, value) {
  const a = value(from);
  const b = value(to);
  const start = Number.isInteger(from[0]) ? 0 : (b - value(before)) / 2;
  const end = Number.isInteger(to[0]) ? 0 : (value(after) - a) / 2;
  return hermite(a, b, start, end, u);
}

/** The same without ever overshooting, so that the logo arrives upright. */
function monotone([before, from, to, after], u, value) {
  const slope = (left, right) =>
    right[0] > left[0]
      ? (value(right) - value(left)) / (right[0] - left[0])
      : 0;
  const here = slope(from, to);
  const at = (neighbour, row) =>
    Number.isInteger(row[0]) || neighbour * here <= 0
      ? 0
      : (2 * neighbour * here) / (neighbour + here);
  const span = to[0] - from[0];
  const start = at(slope(before, from), from) * span;
  const end = at(slope(to, after), to) * span;
  return hermite(value(from), value(to), start, end, u);
}

/** How far away the returned `look` point lies. Only its direction counts. */
const LOOK_DISTANCE = 100;

/**
 * The camera at any position of the visit.
 * @param {number} position 0 to 5
 * @param {View} view
 * @returns {Camera}
 */
export function cameraAt(position, view) {
  const set = CAMERA_SETS[view.cameraSet ?? cameraSet(view)];
  const { rows } = set;
  const last = rows.length - 1;
  let index = 0;
  while (index < last - 1 && position > rows[index + 1][0]) index++;
  const from = rows[index];
  const to = rows[index + 1];
  const around = [
    rows[Math.max(0, index - 1)],
    from,
    to,
    rows[Math.min(last, index + 2)],
  ];
  const u = Math.min(1, Math.max(0, (position - from[0]) / (to[0] - from[0])));

  const direction = monotone(around, u, heading);
  const upward = monotone(around, u, upwardAngle);
  const at = /** @type {[number, number, number]} */ ([
    smooth(around, u, (row) => row[1][0]),
    smooth(around, u, (row) => row[1][1]),
    Math.exp(smooth(around, u, (row) => Math.log(row[1][2]))),
  ]);
  const flat = Math.cos(upward) * LOOK_DISTANCE;

  let fov = smooth(around, u, (row) => row[3]);
  if (set.framedAs) {
    const cityHeight = view.height - (view.top ?? 0);
    const wider = Math.max(1, (set.framedAs * cityHeight) / view.width);
    const half = (fov * Math.PI) / 360;
    fov = (Math.atan(Math.tan(half) * wider) * 360) / Math.PI;
  }

  return {
    at,
    look: [
      at[0] + Math.sin(direction) * flat,
      at[1] + Math.cos(direction) * flat,
      at[2] + Math.sin(upward) * LOOK_DISTANCE,
    ],
    fov,
    shift: [
      smooth(around, u, (row) => row[4][0]),
      smooth(around, u, (row) => row[4][1]),
    ],
  };
}

/**
 * Where a section stands on the page, in small window heights. `inFlight`: it
 * scrolls by inside a flight and is no stop of the camera. That is `idea` on the
 * long page only; on the short one it is a section like the others.
 * @typedef {{ top: number, height: number, inFlight?: boolean }} Place
 */

/**
 * From scrolling to progress: even within a flight, without the shared-out
 * pace, which `scene/journey.js` adds.
 * @param {number} scrolled scrolled length, in small window heights
 * @param {Place[]} places one for each position on this page, in order
 * @returns {number} from 0 to the last position on the page
 */
export function progressAt(scrolled, places) {
  if (scrolled <= 0) return 0;
  for (let position = 1; position < places.length; position++) {
    const arrives = places[position].top - HOLD_BEFORE;
    if (scrolled >= arrives) continue;
    const before = places[position - 1];
    // The descent begins with the first scroll, not after a dead stretch.
    const leaves =
      position === 1 ? 0 : before.top + before.height - HOLD_BEFORE;
    if (scrolled <= leaves) return position - 1;
    return position - 1 + (scrolled - leaves) / (arrives - leaves);
  }
  return places.length - 1;
}

/**
 * The section in which the visitor is, for `keepPlace` and the language switch:
 * the one in the middle of the window. A flight belongs to the section it leads
 * to, unless a section inside the flight can be seen (US-13/AC-5).
 * @param {number} scrolled
 * @param {Place[]} places all sections, in order
 * @returns {number} its index
 */
export function placeAt(scrolled, places) {
  const middle = scrolled + 0.5;
  let index = places.findIndex(
    ({ top, height, inFlight }) => !inFlight && middle < top + height,
  );
  if (index === -1) index = places.length - 1;
  const seen = places[index - 1];
  return seen?.inFlight &&
    middle < places[index].top &&
    seen.top < scrolled + 1 &&
    seen.top + seen.height > scrolled
    ? index - 1
    : index;
}

/**
 * Where to scroll to arrive at a section: its beginning, or with it in the
 * middle of the window if it lies inside a flight.
 * @param {Place} place
 */
export function arrivalAt({ top, height, inFlight }) {
  return inFlight ? top + height / 2 - 0.5 : top;
}

/**
 * Where to scroll after the window has changed, so that the visitor stays in
 * the same section (US-10/AC-5).
 * @param {number} scrolled in the old window
 * @param {Place[]} before all sections in the old window
 * @param {Place[]} after the same sections in the new window
 * @param {boolean} turned between wide and tall: a flight, or a section that is
 *   still coming in, ends at the beginning of its section
 * @returns {number} in small heights of the new window
 */
export function keepPlace(scrolled, before, after, turned) {
  const middle = scrolled + 0.5;
  const index = placeAt(scrolled, before);
  const old = before[index];
  const now = after[index];
  // A text stands at the bottom of its section. One that was just coming in
  // could be below the window after turning, so the section arrives in full.
  // Not the first: above it is only a notice, and nothing comes in there.
  if (turned && index > 0 && (old.inFlight || scrolled < old.top)) {
    return arrivalAt(now);
  }
  if (!old.inFlight && middle >= old.top) {
    return now.top + ((scrolled - old.top) / old.height) * now.height;
  }

  // The same part of the flight, or of what stands in it.
  const edgesOf = (places) =>
    places.flatMap(({ top, height }) => [top, top + height]);
  const edges = edgesOf(before);
  const next = edges.findIndex((edge) => middle < edge);
  const [start, end] = [edges[next - 1], edges[next]];
  const [nowStart, nowEnd] = edgesOf(after).slice(next - 1, next + 1);
  const part = (middle - start) / (end - start);
  return nowStart + part * (nowEnd - nowStart) - 0.5;
}
