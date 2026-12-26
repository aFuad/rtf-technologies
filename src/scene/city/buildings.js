/** All buildings: one mesh and its shader. Windows are drawn in the shader. */
import {
  BufferGeometry,
  Float32BufferAttribute,
  Mesh,
  ShaderMaterial,
} from "three";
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
} from "../shader-parts.js";
import { STONE_WALLS } from "./baku.js";
import { ID_STEPS, inset, STYLE } from "./plan.js";

/** Width of the bright roof edge. */
const RIM = 0.11;
/** Sides shorter than this cannot be seen. */
const SHORTEST = 0.02;

const distance = (a, b) => Math.hypot(b[0] - a[0], b[1] - a[1]);

/**
 * Walls and roofs. `facade` is, on walls: way along the walls, id, height of
 * the roof, style; on roofs: 0 at the edge and 1 inside the rim, then the same.
 * @param {import("./plan.js").Building[]} buildings
 * @param {import("./baku.js").Corner[]} shapes finished triangles besides them
 */
export function buildingGeometry(buildings, shapes) {
  const position = [];
  const normal = [];
  const facade = [];

  for (const { outline, from, height, id, style, open } of buildings) {
    const add = ([x, y], up, direction, along) => {
      position.push(x, up, -y);
      normal.push(...direction);
      facade.push(along, id, height, style);
    };
    const roof = (point, inside) => add(point, height, [0, 1, 0], inside);
    const inner = inset(outline, RIM);
    const innerCorner = (point) =>
      inner.reduce((best, corner) =>
        distance(corner, point) < distance(best, point) ? corner : best,
      );
    let along = 0;

    outline.forEach((a, index) => {
      const b = outline[(index + 1) % outline.length];
      const length = distance(a, b);
      if (length < SHORTEST) return;
      const out = [(b[1] - a[1]) / length, 0, (b[0] - a[0]) / length];
      const end = along + length;
      add(a, from, out, along);
      add(b, from, out, end);
      add(b, height, out, end);
      add(a, from, out, along);
      add(b, height, out, end);
      add(a, height, out, along);
      along = end;
      if (open || inner.length < 3) return;
      roof(a, 0);
      roof(b, 0);
      roof(innerCorner(b), 1);
      roof(a, 0);
      roof(innerCorner(b), 1);
      roof(innerCorner(a), 1);
    });
    if (open) continue;
    const middle = inner.length < 3 ? outline : inner;
    for (let index = 1; index < middle.length - 1; index++) {
      roof(middle[0], 1);
      roof(middle[index], 1);
      roof(middle[index + 1], 1);
    }
  }

  for (const { at, normal: direction, facade: values } of shapes) {
    position.push(at[0], at[2], -at[1]);
    normal.push(...direction);
    facade.push(...values);
  }

  const geometry = new BufferGeometry();
  const set = (name, values, size) =>
    geometry.setAttribute(name, new Float32BufferAttribute(values, size));
  set("position", position, 3);
  set("normal", normal, 3);
  set("facade", facade, 4);
  return geometry;
}

const VERTEX = `
attribute vec4 facade;
uniform float rise, hill;
varying vec3 w;
varying vec3 n;
varying vec4 f;
void main() {
  f = facade;
  n = normal;
  vec4 p = modelMatrix * vec4(position.x, position.y * (facade.w > 5.5 ? hill : rise), position.z, 1.);
  w = p.xyz;
  gl_Position = projectionMatrix * viewMatrix * p;
}`;

const FRAGMENT = `
uniform float rise, hill, eyeHeight;
varying vec3 w;
varying vec3 n;
varying vec4 f;
${NOISE}${AVERAGING}${FROM_AVENUE}${SKY}${HAZE}${GILDING}${STONE_WALLS}

vec3 roof(float id, float light) {
  float width = widthOf(f.x) + 1e-4;
  float rim = clamp((.7 - f.x) / width + .5, 0., 1.) * min(1., 1. / width);
  float sheen = .62 + .55 * smoothstep(-20., 120., w.x - w.z * .8) + .22 * (id - .5);
  return ${COLOR.roof} * sheen + ${COLOR.roofEdge} * rim * (.15 + .30 * id)
    + ${COLOR.street} * .16 * light;
}

vec3 wall(float up, float id, float glow) {
  float style = f.w;
  vec2 cell = style < .5 ? vec2(.30, .44) : style < 1.5 ? vec2(.24, .40) : vec2(.62, .44);
  vec2 pane = style < 1.5 ? vec2(.30, .27) : vec2(.42, .20);
  vec2 at = vec2(f.x, up) / cell;
  vec2 width = vec2(widthOf(at.x), widthOf(at.y));
  vec2 window = floor(at);
  float chance = random(window + floor(id * 917.)), tone = random(window.yx * 1.7 + id * 331.);
  float lit = step(.46 + .16 * sin(id * 40.), chance)
    * covered(at.x, .5 - pane.x, .5 + pane.x, width.x)
    * covered(at.y, .5 - pane.y, .5 + pane.y, width.y);
  vec3 near = mix(${COLOR.windowWarm}, ${COLOR.windowPale}, tone) * lit * (.16 + .75 * tone * tone * tone);
  vec3 average = mix(${COLOR.windowWarm}, ${COLOR.windowPale}, .42) * pane.x * pane.y * .72;
  // Windows melt into one glow before they are small enough to flicker.
  vec3 c = ${COLOR.wall} + mix(near, average, smoothstep(.22, .62, max(width.x, width.y)));
  c += ${COLOR.street} * exp(-up * .75) * .17;
  c += ${COLOR.windowWarm} * glow * (.35 + .65 * exp(-up * .5));
  float edge = widthOf(up);
  c += ${COLOR.roofEdge} * .10 * clamp((.08 - (f.z - up)) / max(edge, .03) + .5, 0., 1.)
    * min(1., .08 / max(edge, .001));
  return c * (.80 + .35 * max(dot(n, normalize(vec3(-.5, 0., .8))), 0.));
}

void main() {
  float id = floor(f.y * ${float(ID_STEPS)} + .5) / ${float(ID_STEPS)};
  // From above, the light of the avenue falls on the city beside it.
  float above = smoothstep(20., 110., eyeHeight);
  float beside = max(fromAvenue(vec2(w.x, -w.z)), 0.);
  float up = abs(w.y) / max(f.w > 5.5 ? hill : rise, .02), share = 1.;
  vec3 c;
  if (n.y > .5) c = roof(id, above * exp(-beside * .17));
  else if (f.w > 2.5) c = stone(up, id, share);
  else c = wall(up, id, above * (.24 + .9 * exp(-beside * .24)));
  // A flat dome is a roof too: from above its dark walls would be two dots.
  bool top = n.y > .5 || abs(f.w - ${float(STYLE.dome)}) < .5;
  c = mix(c, top ? logoGold(vec2(w.x, -w.z)) : ${COLOR.gold} * .25, gild);
  gl_FragColor = vec4(mix(c, inHaze(c, w), share), 1.);
  ${FINISH}
}`;

/**
 * @param {import("./plan.js").Building[]} buildings
 * @param {import("./baku.js").Corner[]} shapes
 * @param {Record<string, { value: any }>} uniforms
 */
export function createBuildings(buildings, shapes, uniforms) {
  const mesh = new Mesh(
    buildingGeometry(buildings, shapes),
    new ShaderMaterial({
      uniforms,
      vertexShader: VERTEX,
      fragmentShader: FRAGMENT,
    }),
  );
  mesh.frustumCulled = false;
  return mesh;
}
