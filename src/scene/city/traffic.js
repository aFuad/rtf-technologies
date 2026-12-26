/** Long soft trails of light on the avenue, moved in the shader. */
import {
  AdditiveBlending,
  InstancedBufferAttribute,
  InstancedBufferGeometry,
  Mesh,
  PlaneGeometry,
  ShaderMaterial,
} from "three";
import { COLOR, FINISH, float } from "../shader-parts.js";
import { AVENUE, randomFrom } from "./plan.js";

/** All trails. Any number from the front is spread evenly over the avenue. */
export const TRAILS = 300;

/**
 * Four numbers for each trail: lane (-1 to 1 across the avenue), start, length,
 * and a random share for speed and brightness.
 */
export function planTraffic() {
  const random = randomFrom(77);
  const trails = [];
  for (let index = 0; index < TRAILS; index++) {
    const lane = (Math.floor(random() * 10) - 4.5) / 5;
    trails.push(
      lane + (random() < 0.5 ? -0.035 : 0.035),
      random() * 110 - 46,
      3 + random() * 13,
      random(),
    );
    random(); // keeps the trails of the approved pictures
  }
  return trails;
}

const VERTEX = `
attribute vec4 trail;
uniform float time, eyeHeight, gild;
varying vec3 w;
varying vec2 q;
varying float away;
varying float strength;
void main() {
  away = step(0., trail.x);
  float start = mod(trail.y + 46. + (away * 2. - 1.) * time * (6. + 5. * trail.w), 108.) - 46.;
  float y = clamp(start + (position.y + .5) * trail.z, -46., 60.);
  float across = trail.x * (${float(AVENUE.halfWidth)} - ${float(AVENUE.narrows)} * y) * .985;
  float width = mix(.34, .75, smoothstep(10., 120., eyeHeight));
  w = vec3(${float(AVENUE.x)} + across + position.x * width, .23, -y);
  q = position.xy * 2.;
  strength = (y < 0. ? exp(y / 24.) : 1.) * (.5 + .6 * trail.w) * (1. - gild);
  gl_Position = projectionMatrix * viewMatrix * vec4(w, 1.);
}`;

const FRAGMENT = `
uniform float haze;
varying vec3 w;
varying vec2 q;
varying float away;
varying float strength;
void main() {
  float x = abs(q.x);
  float light = (exp(-x * x * 38.) + exp(-x * x * 5.) * .16 * (1. - x))
    * (1. - pow(abs(q.y), 6.)) * strength;
  if (light < .001) discard;
  vec3 color = mix(${COLOR.headlight} * 1.5, ${COLOR.taillight} * 1.7, step(.5, away));
  // In movement they go down three times as far as the rest (stage.js).
  light /= 1. + (toneMappingExposure - 1.) * 3.;
  gl_FragColor = vec4(color * light * exp(-length(w - cameraPosition) * haze * .4), 1.);
  ${FINISH}
}`;

/** @param {Record<string, { value: any }>} uniforms */
export function createTraffic(uniforms) {
  const plane = new PlaneGeometry(1, 1);
  const geometry = new InstancedBufferGeometry();
  geometry.setIndex(plane.index);
  geometry.setAttribute("position", plane.attributes.position);
  geometry.setAttribute(
    "trail",
    new InstancedBufferAttribute(new Float32Array(planTraffic()), 4),
  );
  geometry.instanceCount = TRAILS;
  const mesh = new Mesh(
    geometry,
    new ShaderMaterial({
      uniforms,
      vertexShader: VERTEX,
      fragmentShader: FRAGMENT,
      transparent: true,
      depthWrite: false,
      blending: AdditiveBlending,
    }),
  );
  mesh.frustumCulled = false;
  mesh.renderOrder = 4;
  return mesh;
}
