/**
 * Water, island, avenue and shoreline. The wet road is the same city upside
 * down (`createReflection`), seen through the avenue.
 */
import {
  CustomBlending,
  DoubleSide,
  Mesh,
  OneFactor,
  OneMinusSrcAlphaFactor,
  PlaneGeometry,
  ShaderMaterial,
} from "three";
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";
import { BOWL, markOutline } from "../../logo/mark.js";
import {
  AVERAGING,
  COLOR,
  FINISH,
  float,
  FROM_AVENUE,
  GILDING,
  HAZE,
  NOISE,
  SKY,
  vec,
  WORLD_VERTEX,
} from "../shader-parts.js";
import { lampStrips, LAMPS, WATER_LIGHTS } from "./baku.js";
import { AVENUE, BAR, BOWL_STEPS } from "./plan.js";

/** Below this height the wet road shows, in full below the second. */
export const REFLECTION_BELOW = 26;
const REFLECTION_FULL = 16;

/** The warm glow round the golden logo: strength, and how far it reaches. */
const GLOW = { strength: 0.013, reach: 26 };

/**
 * `glow(p)`: its strength at a point outside the mark. It needs the true
 * distance: `fromR` jumps at the notch above the leg and would draw a line.
 */
function glowRoundMark() {
  const outline = markOutline(1);
  const [top, bowlStart, bowlEnd, foot, right] = outline;
  const [left, corner] = outline.slice(-2);
  const sides = [
    [corner, top],
    [top, bowlStart],
    [bowlEnd, foot],
    [foot, right],
    [left, corner],
  ];
  const nearest = sides.map(
    ([a, b]) => `away = min(away, toSide(p, ${vec(a)}, ${vec(b)}));`,
  );
  const middle = [BOWL.x, BOWL.y];
  const end = [bowlEnd[0] - BOWL.x, bowlEnd[1] - BOWL.y];
  return `
float toSide(vec2 p, vec2 a, vec2 b) {
  p -= a;
  b -= a;
  return length(p - b * clamp(dot(p, b) / dot(b, b), 0., 1.));
}
float glow(vec2 p) {
  vec2 q = p - ${vec(middle)}, end = ${vec(end)};
  float away = q.x > 0. && end.x * q.y > end.y * q.x ? length(q) - ${float(BOWL.radius)} : 1e4;
  ${nearest.join("\n  ")}
  return ${float(GLOW.strength)} * exp(-away / ${float(GLOW.reach)});
}`;
}

const FRAGMENT = `
uniform float eyeHeight, wet;
varying vec3 w;
${NOISE}${AVERAGING}${FROM_AVENUE}${SKY}${HAZE}${GILDING}${glowRoundMark()}

// How the point on the plan runs across the pixel, taken before any branch:
// inside a branch the graphics chip may give any value.
vec2 acrossX, acrossY;
float widthAlong(vec2 direction) {
  return length(vec2(dot(direction, acrossX), dot(direction, acrossY)));
}
float widest(vec2 dx, vec2 dy) {
  return max(length(dx), length(dy));
}

float softNoise(vec2 p, float width) {
  return mix(noise(p), .5, smoothstep(.25, .7, width));
}
float softCloud(vec2 p, float width) {
  return softNoise(p, width) * .5 + softNoise(p * 2.1, width * 2.1) * .27
    + softNoise(p * 4.3, width * 4.3) * .15 + softNoise(p * 8.7, width * 8.7) * .08;
}
float softCloudOnPlan(vec2 p, vec2 scale) {
  return softCloud(p * scale, widest(acrossX * scale, acrossY * scale));
}
float line(float x, float half_, float width) {
  width = max(width, 1e-4) * .75;
  return max(0., min(abs(x) + width, half_) - max(abs(x) - width, -half_)) / (width * 2.);
}

${WATER_LIGHTS}

float halfWidth(float y) {
  return y < ${float(BAR.bottom)} ? ${float(AVENUE.halfWidth)} - ${float(AVENUE.narrows)} * y : 5.5;
}
float fromT(vec2 p) {
  float stem = max(abs(p.x - ${float(AVENUE.x)}) - halfWidth(p.y), p.y - ${float(BAR.bottom + 1)});
  vec2 d = abs(p - vec2(${float(AVENUE.x)}, ${float(BAR.y)})) - vec2(${float(BAR.halfWidth)}, ${float(BAR.halfHeight)});
  return min(stem, length(max(d, 0.)) + min(max(d.x, d.y), 0.));
}
float fromR(vec2 p) {
  float box = max(max(-p.x, p.y - 100.), -p.y);
  float bowl = p.x < 65. ? -20. : length(p - vec2(65.)) - 35.;
  return max(box, p.y > 30.3 ? bowl : p.x - (100. - p.y));
}

// Seen from above, the traffic runs together: ivory towards us, amber away.
vec3 lightsOf(float side) {
  return mix(vec3(1., .70, .36), vec3(1., .40, .10), side);
}

vec3 stem(vec2 p, float low) {
  float half_ = halfWidth(p.y), x = p.x - ${float(AVENUE.x)}, X = x / half_;
  vec3 c = vec3(0.);
  float dash = covered(p.y / 2.2, .45, 1., widthAlong(vec2(0., 1. / 2.2)));
  for (int i = 1; i < 5; i++) {
    float part = float(i) / 5.;
    c += ${COLOR.lane} * .20 * dash
      * line(abs(x) - part * half_, .055, widthAlong(vec2(sign(x), part * ${float(AVENUE.narrows)})));
  }
  c += ${COLOR.lane} * .34 * line(abs(x) - .16, .045, widthAlong(vec2(1., 0.)));
  vec3 lights = lightsOf(smoothstep(-.35, .35, X));
  vec2 scale = vec2(26. / half_, .035);
  vec2 slant = vec2(1., X * ${float(AVENUE.narrows)});
  float width = widest(
    vec2(dot(acrossX, slant), acrossX.y) * scale,
    vec2(dot(acrossY, slant), acrossY.y) * scale
  );
  float streaks = pow(softCloud(vec2(X * 26., p.y * .035), width), 1.5);
  c += lights * (.10 + 1.25 * exp(-X * X * 7.)) * (.35 + 1.3 * streaks) * (1. - low) * .62;
  return c + lights * .030 * low;
}

vec3 square(vec2 p, float low) {
  float x = (p.x - ${float(AVENUE.x)}) / ${float(BAR.halfWidth)}, y = (p.y - ${float(BAR.y)}) / ${float(BAR.halfHeight)};
  // So wide that a computer shows them in the opening; finer ones average out.
  float streaks = pow(softCloudOnPlan(p, vec2(.05, 2.)), 1.5);
  return ${COLOR.lane} * .3 * low * line(p.y - ${float(BAR.y)}, .06, widthAlong(vec2(0., 1.)))
    + lightsOf(smoothstep(-.9, .9, x)) * (.10 + .95 * exp(-y * y * 3.5)) * (.30 + 1.5 * streaks) * (1. - low) * .62;
}

void main() {
  vec2 p = vec2(w.x, -w.z);
  acrossX = dFdx(p);
  acrossY = dFdy(p);
  float toT = fromT(p), toR = fromR(p), edgeWidth = widthOf(toT);
  float low = 1. - smoothstep(10., 60., eyeHeight);
  float seeThrough = 0.;
  vec3 c = ${COLOR.ground} + ${COLOR.street} * .010 * exp(-max(toR, 0.) / 14.)
    + waterLights(w, toR);
  float X = abs(p.x - ${float(AVENUE.x)}) / halfWidth(p.y);

  if (toT < 0. || (p.y <= 0. && X < 1.)) {
    c = ${COLOR.road} * (.7 + .6 * softCloudOnPlan(p, vec2(3., .6)))
      + (p.y < ${float(BAR.bottom + 0.5)} ? stem(p, low) : square(p, low));
    if (p.y > -.6) c += ${COLOR.goldLight} * line(toT + .42, .085, edgeWidth) * (.9 + 1.3 * (1. - low));
    // South of the city the avenue fades out.
    if (p.y < 0.) c = mix(${COLOR.ground}, c * exp(p.y / 30.), 1. - smoothstep(.955, 1., X));
    // Begins gradually, or its edge shows as a line across the road.
    seeThrough = .26 * wet * low * smoothstep(-46., -16., p.y);
  } else if (toR < 0.) {
    c = ${COLOR.street} * (.20 + .26 * exp(-toT * .35)) * (.75 + .5 * softCloudOnPlan(p, vec2(.7)));
  }
  if (gild > 0.) {
    float gold = clamp(.5 - max(toR, -toT) / widest(acrossX, acrossY), 0., 1.);
    vec3 beside = ${COLOR.ground} + ${COLOR.street} * glow(p) * step(0., toR);
    c = mix(c, mix(beside, logoGold(p), gold), gild);
  }

  gl_FragColor = vec4(inHaze(c, w), 1.);
  ${FINISH}
  // The mirrored city fades in from above, so that it does not pop up.
  gl_FragColor.rgb *= 1. - seeThrough;
  gl_FragColor.a = 1. - seeThrough * (1. - smoothstep(${float(REFLECTION_FULL)}, ${float(REFLECTION_BELOW)}, eyeHeight));
}`;

/**
 * Where the ground is divided: closely under the avenue, widely outside. In one
 * piece, 3000 units long, the graphics chip loses so much accuracy that the
 * road markings jump by a pixel while the camera moves.
 */
const GROUND_X = [
  -1500, -300, -60, 0, 20, 30, 42.5, 55, 65, 100, 160, 400, 1600,
];
const GROUND_Y = [
  -1500, -300, -120, -90, -70, -50, -40, -30, -20, -10, 0, 10, 20, 30, 40, 50,
  60, 70, 100, 160, 400, 1600,
];

function groundGeometry() {
  const geometry = new PlaneGeometry(
    1,
    1,
    GROUND_X.length - 1,
    GROUND_Y.length - 1,
  );
  const { position } = geometry.attributes;
  for (let index = 0; index < position.count; index++) {
    const row = Math.floor(index / GROUND_X.length);
    position.setXY(
      index,
      GROUND_X[index % GROUND_X.length],
      GROUND_Y[GROUND_Y.length - 1 - row],
    );
  }
  return geometry;
}

/** @param {Record<string, { value: any }>} uniforms */
export function createGround(uniforms) {
  const mesh = new Mesh(
    groundGeometry(),
    new ShaderMaterial({
      uniforms,
      vertexShader: WORLD_VERTEX,
      fragmentShader: FRAGMENT,
      transparent: true,
      // The colour already has its share.
      blending: CustomBlending,
      blendSrc: OneFactor,
      blendDst: OneMinusSrcAlphaFactor,
    }),
  );
  mesh.rotation.x = -Math.PI / 2;
  mesh.position.y = -0.01;
  mesh.frustumCulled = false;
  mesh.renderOrder = 3;
  return mesh;
}

/**
 * Half the width of the line of light. In the golden logo only its inner half is
 * left, so that the outline is exactly the logo's.
 */
const SHORE = 0.13;
/** The same in every corner, so no pixel at an edge takes a lamp for the line. */
const NO_LAMP = -9;

/** One line of light round the island and along the T, and the lamps on it. */
export function createShoreline(uniforms) {
  const outline = markOutline(BOWL_STEPS);
  const pieces = outline.map(([x, y], index) => {
    const next = outline[(index + 1) % outline.length];
    const length = Math.hypot(next[0] - x, next[1] - y);
    const strip = (width, height, outwards) =>
      new PlaneGeometry(width, height)
        .translate(0, outwards, 0)
        .rotateX(-Math.PI / 2)
        .rotateY(Math.atan2(next[1] - y, next[0] - x))
        .translate((x + next[0]) / 2, 0.03, -(y + next[1]) / 2);
    const piece = strip(length + 0.2, 2 * SHORE, 0);
    const within = strip(length, SHORE, -SHORE / 2);
    piece.attributes.uv.array.fill(NO_LAMP);
    return piece.setAttribute("inLogo", within.attributes.position);
  });
  const lamps = lampStrips().map((lamp) =>
    lamp.setAttribute("inLogo", lamp.attributes.position.clone()),
  );
  const mesh = new Mesh(
    mergeGeometries([...pieces, ...lamps]),
    new ShaderMaterial({
      uniforms,
      side: DoubleSide,
      vertexShader: `
attribute vec3 inLogo;
uniform float gild;
varying vec3 w;
varying vec2 at;
void main() {
  w = mix(position, inLogo, gild);
  at = uv;
  gl_Position = projectionMatrix * modelViewMatrix * vec4(w, 1.);
}`,
      fragmentShader: `
varying vec3 w;
varying vec2 at;
${AVERAGING}${SKY}${HAZE}${GILDING}${LAMPS}
void main() {
  vec3 c = at.y > ${float(NO_LAMP / 2)} ? lamp(at) : inHaze(${COLOR.goldLight} * mix(1.7, .62, gild), w);
  gl_FragColor = vec4(c, 1.);
  ${FINISH}
}`,
    }),
  );
  mesh.frustumCulled = false;
  return mesh;
}

/**
 * The same shapes upside down. The avenue lets them through a little.
 * @param {Mesh} mesh shares its shapes and its material
 */
export function createReflection(mesh) {
  const reflection = new Mesh(mesh.geometry, mesh.material);
  reflection.scale.y = -1;
  reflection.frustumCulled = false;
  reflection.renderOrder = 1;
  return reflection;
}
