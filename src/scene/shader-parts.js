/**
 * Shader text that several shaders share. All of it works in plan units, with
 * heights upwards (`w.y`), and in linear RGB until `FINISH`.
 *
 * The rules against flicker (`architecture.md`) live here: `covered()` and
 * `line()` give the part of a pixel that something covers, so nothing gets
 * thinner than a pixel; it gets fainter instead.
 */
import { AVENUE, BAR } from "./city/plan.js";
import { PALETTE } from "./palette.js";

/** @param {number} value */
export const float = (value) => value.toFixed(4);
/** @param {number[]} values */
export const vec = (values) =>
  `vec${values.length}(${values.map(float).join(",")})`;

/** Every scene colour as shader text. */
export const COLOR = Object.fromEntries(
  Object.entries(PALETTE).map(([name, color]) => [name, vec(color)]),
);

/** Random values without `sin`, so that they are the same on every graphics chip. */
export const NOISE = `
float random(vec2 p) {
  p = fract(p * vec2(.1031, .1030));
  p += dot(p, p.yx + 33.33);
  return fract((p.x + p.y) * p.x);
}
float noise(vec2 p) {
  vec2 i = floor(p), f = fract(p);
  f = f * f * (3. - 2. * f);
  return mix(
    mix(random(i), random(i + vec2(1, 0)), f.x),
    mix(random(i + vec2(0, 1)), random(i + vec2(1, 1)), f.x),
    f.y
  );
}`;

/**
 * `widthOf`: how far a value runs within one pixel.
 * `covered`: how much of a pixel of width `w` at `x` lies in the repeating
 * strip from `a` to `b` of every whole number.
 */
export const AVERAGING = `
float widthOf(float value) {
  return length(vec2(dFdx(value), dFdy(value)));
}
float covered(float x, float a, float b, float w) {
  w = max(w, 1e-4);
  vec2 ends = vec2(x - w * .5, x + w * .5);
  vec2 sum = floor(ends) * (b - a) + clamp(fract(ends) - a, 0., b - a);
  return (sum.y - sum.x) / w;
}`;

/** How far a point of the plan lies outside the avenue and its square. */
export const FROM_AVENUE = `
float fromAvenue(vec2 p) {
  float across = abs(p.x - ${float(AVENUE.x)});
  return p.y < ${float(BAR.bottom + 1)}
    ? across - (${float(AVENUE.halfWidth)} - ${float(AVENUE.narrows)} * p.y)
    : max(abs(p.y - ${float(BAR.y)}) - ${float(BAR.halfHeight)}, across - ${float(BAR.halfWidth)});
}`;

/** The sky without its clouds. It is also the colour of the haze. */
export const SKY = `
vec3 belowHorizon(vec3 color, vec3 d) {
  return color * mix(${COLOR.ground} * 30., vec3(1.), exp(min(d.y, 0.) * 9.));
}
vec3 clearSky(vec3 d) {
  float up = max(d.y, 0.), side = atan(d.x, -d.z);
  return ${COLOR.skyHigh} + ${COLOR.haze} * exp(-up * 4.5) * 1.1
    + ${COLOR.skyGlow} * exp(-up * 17.) * (.035 + .20 * exp(-side * side * 3.5));
}`;

/** Needs `SKY`. Near points are left out, which saves time. */
export const HAZE = `
uniform float haze;
vec3 inHaze(vec3 color, vec3 w) {
  vec3 ray = w - cameraPosition;
  float far = length(ray);
  float amount = (1. - exp(-max(far - 14., 0.) * haze)) * exp(-max(w.y, 0.) * .035);
  if (amount < .003) return color;
  vec3 d = normalize(vec3(ray.x, max(ray.y, 0.) * .4 + min(ray.y, 0.) * .55, ray.z));
  return mix(color, belowHorizon(clearSky(d), d) * mix(.55, 1., smoothstep(60., 400., far)), amount);
}`;

/** The logo's gold with one soft diagonal light, for a point of the plan. */
export const GILDING = `
uniform float gild;
vec3 logoGold(vec2 p) {
  float a = (p.x * .62 + p.y * .78 - 84.) / 30.;
  return ${COLOR.gold} * (.34 + .62 * exp(-a * a)) + ${COLOR.goldLight} * .10 * exp(-a * a * 7.);
}`;

/** Tone mapping, then a fixed fine grain against bands in dark areas. */
export const FINISH = `
#include <tonemapping_fragment>
#include <colorspace_fragment>
gl_FragColor.rgb += (fract(52.9829189 * fract(dot(floor(gl_FragCoord.xy), vec2(.06711056, .00583715)))) - .5) * 1.5 / 255.;`;

/** Hands the point in the world on to the fragment shader. */
export const WORLD_VERTEX = `
varying vec3 w;
void main() {
  vec4 p = modelMatrix * vec4(position, 1.);
  w = p.xyz;
  gl_Position = projectionMatrix * viewMatrix * p;
}`;
