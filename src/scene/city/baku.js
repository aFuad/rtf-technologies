/**
 * What gives the city the character of Baku: a hillside full of lights, the far
 * shore of the bay, derricks in the water, an old quarter behind its wall, lamps
 * on the promenade, and the shader text for stone and water (`ux-spec.md`,
 * section 10). General features only: no real building, also not simplified
 * (BR-22).
 *
 * Everything becomes part of a mesh that the city has anyway.
 */
import { PlaneGeometry } from "three";
import { COLOR, float } from "../shader-parts.js";
import {
  areaOf,
  AVENUE,
  centreOf,
  cutToPlot,
  ID_STEPS,
  inOldQuarter,
  inset,
  PIECES,
  planCity,
  randomFrom,
  STYLE,
} from "./plan.js";

/** @typedef {import("./plan.js").Point} Point */
/** @typedef {import("./plan.js").Building} Building */

const roundId = (value) => Math.round(value * ID_STEPS) / ID_STEPS;

/** @returns {Point[]} */
function circle([x, y], radius, corners) {
  return Array.from({ length: corners }, (_, index) => {
    const angle = (index * 2 * Math.PI) / corners;
    return [x + radius * Math.cos(angle), y + radius * Math.sin(angle)];
  });
}

const distance = (a, b) => Math.hypot(b[0] - a[0], b[1] - a[1]);

// ---- the old quarter

/** Side of a house with half its lane. */
const HOUSE = 2.55;
const COLUMNS = [18, 32];
const ROWS = 19;
const SMALLEST_HOUSE = 0.5;
const HALF_LANE = 0.09;

/** Middle and radius. */
const DOMES = [
  [[57.6, 43.2], 1.15],
  [[60.3, 44.9], 0.85],
];
const DOME_BASE = 1;

/** Along the avenue, from y to y. Between them is the gate, at the web place. */
const WALLS = [
  [1.2, 16.2],
  [23.6, 32],
];
const TOWERS = [1.2, 8.8, 16.2, 23.6, 28, 32];

/** `away` from the avenue's right edge. */
const besideAvenue = (y, away) => [
  AVENUE.x + AVENUE.halfWidth - AVENUE.narrows * y + away,
  y,
];

/** Free for the wall, and in front of the web place for its forecourt. */
function isKeptFree([x, y]) {
  const [edge] = besideAvenue(y, 0);
  return (
    x - edge < (y > 14.5 && y < 24.5 ? 5.6 : 1.5) ||
    DOMES.some(([middle, radius]) => distance([x, y], middle) < radius + 0.9)
  );
}

/** Low in front of the web place, higher at the back. */
function houseHeight([x, y], random) {
  if (y > 31 && x > 58) return 0.9 + random * 1.3;
  if (y > 8 && y < 30 && x < 66) return 0.42 + random * 0.42;
  return 0.55 + random * 1.05;
}

/** Small houses with flat roofs, in staggered rows with crooked lanes. */
function planHouse(piece, column, row) {
  if ((column * 31 + row * 17) % 11 === 0) return undefined;
  const random = randomFrom(
    ((column * 7919 + row * 104729 + 77) % 2147483646) + 1,
  );
  // The first two numbers of neighbouring houses are too much alike.
  random();
  random();
  const [left, right, bottom, top] = [random(), random(), random(), random()];
  const x = column * HOUSE + (row % 2) * HOUSE * 0.45;
  const y = row * HOUSE + ((column * 0.618) % 1) * HOUSE * 0.8;
  const plot = cutToPlot(
    piece,
    x + left * 0.75,
    y + bottom * 0.7,
    x + HOUSE + 0.02 + (right - 0.5) * 0.5,
    y + HOUSE - 0.12 + (top - 0.5) * 0.3,
  );
  if (plot.length < 3 || areaOf(plot) < SMALLEST_HOUSE) return undefined;
  const middle = centreOf(plot);
  if (!inOldQuarter(middle) || isKeptFree(middle)) return undefined;
  const outline = inset(plot, HALF_LANE);
  if (outline.length < 3) return undefined;
  return {
    outline,
    from: 0,
    height: houseHeight(middle, random()),
    id: roundId(random()),
    style: random() < 0.45 ? STYLE.house : 0,
  };
}

function planWall(from, to) {
  const strip = (near, far) => [
    besideAvenue(from, near),
    besideAvenue(from, far),
    besideAvenue(to, far),
    besideAvenue(to, near),
  ];
  const wall = { from: 0, id: 0.5, style: STYLE.wall };
  return [
    { ...wall, outline: strip(0.62, 1), height: 0.78 },
    // The battlements: a thin sheet, cut out by the shader.
    { ...wall, outline: strip(0.6, 0.68), height: 1.04, open: true },
  ];
}

/** Whether two convex outlines, both anticlockwise, have an area in common. */
export function overlap(one, other) {
  const separates = (polygon, points) =>
    polygon.some((a, index) => {
      const b = polygon[(index + 1) % polygon.length];
      return points.every(
        ([x, y]) =>
          (b[0] - a[0]) * (y - a[1]) - (b[1] - a[1]) * (x - a[0]) < 1e-9,
      );
    });
  return !separates(one, other) && !separates(other, one);
}

/** Houses, wall, towers and the bases of the domes. @returns {Building[]} */
export function planOldQuarter() {
  const buildings = [];
  const blocks = planCity();
  const isFree = ({ outline }) =>
    !blocks.some((block) => overlap(outline, block.outline));
  for (const piece of PIECES) {
    for (let column = COLUMNS[0]; column < COLUMNS[1]; column++) {
      for (let row = 0; row < ROWS; row++) {
        const house = planHouse(piece, column, row);
        if (house && isFree(house)) buildings.push(house);
      }
    }
  }
  const plain = { from: 0, id: 0.5 };
  return [
    ...buildings,
    ...WALLS.flatMap(([from, to]) => planWall(from, to)),
    ...TOWERS.map((y) => ({
      ...plain,
      outline: circle(besideAvenue(y, 0.95), 0.62, 10),
      height: 1.42,
      style: STYLE.wall,
    })),
    ...DOMES.map(([middle, radius]) => ({
      ...plain,
      outline: circle(middle, radius + 0.12, 8),
      height: DOME_BASE,
      style: STYLE.house,
    })),
  ];
}

// ---- shapes that are not buildings with an outline

/**
 * A corner of a triangle: point on the plan and height, normal, and `facade` as
 * in `buildingGeometry`.
 * @typedef {{ at: [number, number, number], normal: number[], facade: number[] }} Corner
 */

const quad = (a, b, c, d) => [a, b, c, a, c, d];

/** @returns {Corner[]} */
function dome([x, y], radius) {
  const AROUND = 12;
  const UP = 4;
  const corner = (i, j) => {
    const turn = (i * 2 * Math.PI) / AROUND;
    const lift = (j * Math.PI) / 2 / UP;
    const across = [
      Math.cos(turn) * Math.cos(lift),
      Math.sin(turn) * Math.cos(lift),
    ];
    return {
      at: [
        x + radius * across[0],
        y + radius * across[1],
        DOME_BASE + radius * 0.95 * Math.sin(lift),
      ],
      // Never steep enough to be taken for a roof.
      normal: [across[0], Math.min(0.49, Math.sin(lift)), -across[1]],
      facade: [0, 0.5, 2.4, STYLE.dome],
    };
  };
  const corners = [];
  for (let j = 0; j < UP; j++) {
    for (let i = 0; i < AROUND; i++) {
      const face = quad(
        corner(i, j),
        corner(i + 1, j),
        corner(i + 1, j + 1),
        corner(i, j + 1),
      );
      // At the top two corners are one.
      corners.push(...(j === UP - 1 ? face.slice(0, 3) : face));
    }
  }
  return corners;
}

/** The hillside closes round this point like a theatre. */
const MIDDLE = [46, 44];
/** `turn` from "up the avenue" to the right, in radians. */
const around = (turn, away) => [
  MIDDLE[0] + Math.sin(turn) * away,
  MIDDLE[1] + Math.cos(turn) * away,
];
const facingMiddle = (turn) => [-Math.sin(turn), 0, Math.cos(turn)];

/** Its three crests: where, how wide, how high. */
const CRESTS = [
  [0.2, 0.34, 1],
  [-0.55, 0.42, 0.78],
  [-1.35, 0.4, 0.42],
];
const HILL = {
  from: -1.75,
  to: 0.4,
  rows: 5,
  first: 92,
  apart: 13,
  step: 3.6,
};
/** It sinks towards the bay, so that the water lies open to the right. */
const hillAt = (turn) =>
  crestAt(turn) * Math.min(1, Math.max(0.12, (0.46 - turn) / 0.42));
/** Two rows: how far behind the shore, how high at least, and how much more. */
const SHORE = {
  from: 0.36,
  to: 2.35,
  rows: [
    [0, 0.9, 1.2],
    [9, 1.6, 3],
  ],
};
/** From the hill's foot in a long bow round the bay. */
function shoreAt(turn) {
  const part = Math.min(1, (turn - SHORE.from) / 0.62);
  return 104 + 82 * part * part * (3 - 2 * part) + Math.max(0, turn - 1.6) * 14;
}
/** Where, how far and how high. */
const DERRICKS = [
  [0.63, 99, 11],
  [1, 132, 13],
  [1.09, 150, 15],
  [1.2, 138, 12],
  [1.55, 132, 12],
];
/** Half the foot of a derrick, as a share of its height. */
const FOOT = 0.17;

const crestAt = (turn) =>
  CRESTS.reduce(
    (sum, [middle, width, height]) =>
      sum + height * Math.exp(-(((turn - middle) / width) ** 2)),
    0,
  );

/** One house front that faces the city. Its foot is hidden by the row before. */
function front(from, to, away, bottom, top, id) {
  const [a, b] = [around(from, away), around(to, away)];
  const length = distance(a, b);
  const normal = facingMiddle((from + to) / 2);
  const corner = (point, height, along) => ({
    at: [...point, height],
    normal,
    facade: [along, id, top, STYLE.hillside],
  });
  return quad(
    corner(a, bottom * 0.6, 0),
    corner(b, bottom * 0.6, length),
    corner(b, top, length),
    corner(a, top, 0),
  );
}

function hillside(random) {
  const corners = [];
  for (let row = 0; row < HILL.rows; row++) {
    const away = HILL.first + row * HILL.apart;
    let turn = HILL.from;
    while (turn < HILL.to) {
      const width = ((2.6 + random() * 4.2) / away) * 1.25;
      const ground = hillAt(turn + width / 2) * row * HILL.step;
      const height = 1.6 + random() * 2.6 + (random() > 0.93 ? 1.2 : 0);
      const id = roundId(random());
      const top = ground + height;
      corners.push(...front(turn, turn + width, away, ground, top, id));
      // A lane here and there, but not where only the bright sky is behind it.
      const lane = random() < 0.15 && row < HILL.rows - 1;
      turn += width + (lane ? 0.006 : 0);
    }
  }
  return corners;
}

function farShore(random) {
  const corners = [];
  for (const [behind, least, more] of SHORE.rows) {
    let turn = SHORE.from;
    while (turn < SHORE.to) {
      const away = shoreAt(turn) + behind;
      const width = (2.6 + random() * 4) / away;
      const height = least + random() * more * (random() > 0.85 ? 1.7 : 1);
      const id = roundId(random());
      corners.push(...front(turn, turn + width, away, 0, height, id));
      turn += width * (1 + random() * 0.12);
    }
  }
  return corners;
}

/** A flat sheet. The shader cuts its lattice out. */
function derrick([turn, away, height]) {
  const [x, y] = around(turn, away);
  const half = height * FOOT;
  const corner = (side, up) => ({
    at: [
      x + Math.cos(turn) * side * half,
      y - Math.sin(turn) * side * half,
      up,
    ],
    normal: facingMiddle(turn),
    facade: [side * half, 0, height, STYLE.derrick],
  });
  return quad(
    corner(-1, 0),
    corner(1, 0),
    corner(1, height),
    corner(-1, height),
  );
}

/** All the shapes that `planOldQuarter` leaves out. @returns {Corner[]} */
export function bakuShapes() {
  const random = randomFrom(4711);
  return [
    ...DOMES.flatMap(([middle, radius]) => dome(middle, radius)),
    ...hillside(random),
    ...farShore(random),
    ...DERRICKS.flatMap(derrick),
  ];
}

/** Along the lower edges, the right leg and the left edge of the mark. */
const PROMENADE = [
  [[0.4, 0.5], [24.6, 0.5]], // prettier-ignore
  [[60.6, 0.5], [98.6, 0.5]], // prettier-ignore
  [[98.6, 1.1], [70.4, 29.4]], // prettier-ignore
  [[0.5, 99], [0.5, 1]], // prettier-ignore
];
const STRIP = { height: 1.5, from: 0.05 };
/** One lamp every so many units, how high it hangs, its radius and its glow's. */
const LAMP = { every: 2.6, height: 1.15, radius: 0.13, glow: 0.3 };
/** From this height of the camera on there are no lamps. */
const LAMPS_BELOW = 60;

/** Light on the water: at the shore, far out, and evenly beside the shore. */
const WATER = { shore: 0.16, far: 0.4, even: 0.012 };
/** Heights of the camera at which it shows in full, and not at all. */
const WATER_BELOW = [12, 46];

/** Upright strips from which `LAMPS` cuts lamps and posts. */
export function lampStrips() {
  return PROMENADE.map(([a, b]) => {
    const length = distance(a, b);
    const strip = new PlaneGeometry(length, STRIP.height);
    const { uv } = strip.attributes;
    for (let i = 0; i < uv.count; i++) {
      uv.setXY(i, uv.getX(i) * length, uv.getY(i) * STRIP.height);
    }
    return strip
      .rotateY(Math.atan2(b[1] - a[1], b[0] - a[0]))
      .translate(
        (a[0] + b[0]) / 2,
        STRIP.from + STRIP.height / 2,
        -(a[1] + b[1]) / 2,
      );
  });
}

// ---- shader text

/**
 * `stone(up, id, share)`: the colour of all walls with a style from `house` on.
 * `share` gets how much of the haze lies over it. Needs `f`, `n`, `NOISE` and
 * `AVERAGING`. A shape has one style, so its branch is the same in all pixels
 * and `widthOf` may be used inside.
 */
export const STONE_WALLS = `
// How much of a pixel of width w lies on the inner side of an edge.
float within(float inside, float w) {
  return clamp(inside / max(w, .02) + .5, 0., 1.);
}

// An arcade below, arched windows above, a cornice, and light from the street.
vec3 house(float up, float id) {
  float across = f.x / .72, x = abs(fract(across) - .5), storey = (up - 1.) / .85;
  float wide = widthOf(across), high = widthOf(up / .85);
  bool below = up < 1.;
  float y = below ? up : fract(storey);
  float halfOpening = below ? .33 : .20;
  float arch = (below ? .60 : .62) + sqrt(max(halfOpening * halfOpening - x * x, 0.)) * .6;
  float opening = within(halfOpening - x, wide) * within(arch - y, high)
    * within(y - (below ? 0. : .16), high);
  float tone = random(vec2(floor(across), floor(storey) + floor(id * 731.)));
  float flood = .055 + .40 * exp(-up * .62) + .10 * exp(-max(f.z - up, 0.) * 3.);
  float pillars = 1. - .30 * smoothstep(.40, .47, x);
  float bands = max(
    1. - smoothstep(0., .05 + high * .6, abs(up - 1.03)),
    1. - smoothstep(0., .07 + high * .6, abs(up - f.z + .10))
  );
  vec3 wall = ${COLOR.stone} * flood * (pillars + .55 * bands) * (.85 + .3 * id);
  float lit = below ? .55 : (.16 + .5 * tone * tone) * step(.5, tone);
  vec3 inside = mix(${COLOR.windowWarm}, ${COLOR.windowPale}, tone) * lit + ${COLOR.roof};
  vec3 average = mix(${COLOR.stone} * flood * .9,
    mix(${COLOR.windowWarm}, ${COLOR.windowPale}, .45) * .20, .36);
  return mix(mix(wall, inside, opening), average, smoothstep(.22, .6, max(wide, high)));
}

// The town wall: courses of stone, with battlements on its thin sheet.
vec3 townWall(float up) {
  float merlon = f.x / .62, course = up / .13;
  float along = f.x / .27 + .5 * mod(floor(course), 2.);
  float high = widthOf(course), wide = widthOf(f.x / .27), merlonWide = widthOf(merlon);
  if (up > f.z - .26 && fract(merlon) > .56 && merlonWide < .5) discard;
  float joints = max(1. - covered(course, .12, 1., high), 1. - covered(along, .07, 1., wide));
  float tone = random(vec2(floor(along), floor(course)));
  vec3 c = ${COLOR.stone} * (.05 + .46 * exp(-up * 1.25))
    * (1. - .22 * mix(joints, .18, smoothstep(.4, .9, high)))
    * (.85 + .3 * mix(tone, .5, smoothstep(.3, .8, max(wide, high))));
  return c + ${COLOR.stone} * .10 * smoothstep(f.z - .36, f.z - .26, up);
}

// Plain stone.
vec3 dome(float up) {
  float light = .30 + .85 * max(dot(n, normalize(vec3(-.75, .2, .65))), 0.);
  return ${COLOR.stone} * (.075 + .42 * exp(-up * .24)) * light
    * (.9 + .2 * noise(vec2(f.x * 3., up * 6.)));
}

// Small windows far away; soon only their average.
vec3 hillside(float up, float id) {
  vec2 at = vec2(f.x / .62, up / .80), width = vec2(widthOf(at.x), widthOf(at.y));
  float chance = random(floor(at) + floor(id * 917.)), tone = random(floor(at).yx * 1.7 + id * 331.);
  float window = covered(at.x, .24, .76, width.x) * covered(at.y, .26, .70, width.y);
  vec3 near = mix(${COLOR.windowWarm}, ${COLOR.windowPale}, tone)
    * step(.60, chance) * window * (.30 + 1.5 * tone * tone * tone);
  vec3 average = mix(${COLOR.windowWarm}, ${COLOR.windowPale}, .42) * .052;
  return vec3(.012, .009, .007)
    + mix(near, average, smoothstep(.35, .8, max(width.x, width.y)))
    + ${COLOR.stone} * .05 * exp(-max(f.z - up, 0.) * 1.2) * id;
}

// Two legs, crossed braces, one lamp on top.
vec3 derrick(float up) {
  float part = up / f.z, x = abs(f.x), brace = up / (f.z * .125);
  float halfWidth = f.z * .17 * (1. - .80 * part);
  float rising = abs(mod(brace, 2.) - 1. - x / halfWidth);
  float falling = abs(mod(brace + 1., 2.) - 1. - x / halfWidth);
  float away = min(abs(x - halfWidth), min(rising, falling) * halfWidth * .6);
  if (within(.10 - away, widthOf(f.x)) * step(x, halfWidth + .1) < .35) discard;
  return ${COLOR.stone} * (.30 + .30 * exp(-up * .3))
    + ${COLOR.windowPale} * max(step(.965, part), step(part, .03)) * .8;
}

vec3 stone(float up, float id, out float share) {
  share = 1.;
  if (f.w > 6.5) {
    share = .25;
    return derrick(up);
  }
  if (f.w > 5.5) {
    // While it is low its rows are thin arcs. So it begins with the colour of
    // the water behind it, where the line of sight comes down.
    float shown = smoothstep(.15, .6, hill);
    float down = cameraPosition.y / max(cameraPosition.y - w.y, .1);
    vec3 behind = inHaze(${COLOR.ground}, cameraPosition + (w - cameraPosition) * down);
    share = .62 * shown;
    return mix(behind, hillside(up, id), shown);
  }
  if (f.w > 4.5) return dome(up);
  float side = .72 + .42 * max(dot(n, normalize(vec3(-.5, 0., .8))), 0.);
  return (f.w > 3.5 ? townWall(up) : house(up, id)) * side;
}`;

/**
 * The lights of the town on the dark water, only while the camera is low, so
 * that nothing blurs the mark from above. Needs the ground's own functions.
 */
export const WATER_LIGHTS = `
vec3 waterLights(vec3 w, float toShore) {
  float near = 1. - smoothstep(${WATER_BELOW.map(float).join(", ")}, eyeHeight);
  if (toShore < 0. || near * wet <= 0.) return vec3(0.);
  vec3 ray = w - cameraPosition;
  float side = atan(ray.x, -ray.z), far = length(ray);
  float pillars = noise(vec2(side * 95., far * .045)) * noise(vec2(side * 31., 3. + far * .02));
  float ripples = .55 + .9 * softNoise(vec2(w.x * 1.1, w.z * 3.2), widthAlong(vec2(0., 3.2)));
  return ${COLOR.skyGlow} * near * ripples * (
    pillars * pillars * (${float(WATER.shore)} * exp(-toShore / 26.) + ${float(WATER.far)} * smoothstep(20., 90., far))
    + ${float(WATER.even)} * exp(-toShore / 5.)
  );
}`;

/** `lamp(at)`: `at` in units along the strip and up. All but the lamp is cut. */
export const LAMPS = `
uniform float eyeHeight;
vec3 lamp(vec2 at) {
  float width = max(widthOf(at.x), .02);
  if (eyeHeight > ${float(LAMPS_BELOW)}) discard;
  float x = (fract(at.x / ${float(LAMP.every)}) - .5) * ${float(LAMP.every)}, away = length(vec2(x, at.y - ${float(LAMP.height)}));
  float light = clamp((${float(LAMP.radius)} - away) / width + .5, 0., 1.) * min(1., ${float(LAMP.radius)} / width)
    + .16 * max(0., 1. - away / ${float(LAMP.glow)});
  float post = clamp((.022 - abs(x)) / width + .5, 0., 1.) * min(1., .05 / width)
    * step(at.y, ${float(LAMP.height)}) * .22;
  if (light + post < .09) discard;
  return ${COLOR.windowPale} * (light * 1.7 + post);
}`;
