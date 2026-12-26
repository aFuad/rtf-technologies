/** The night sky with its glow and clouds: one mesh and its shader. */
import { BackSide, Mesh, ShaderMaterial, SphereGeometry } from "three";
import { COLOR, FINISH, float, NOISE, SKY } from "../shader-parts.js";

/** Distance from any camera to the edge of the ground, at least. */
const GROUND_REACH = 1300;

/** @param {Record<string, { value: any }>} uniforms */
export function createSky(uniforms) {
  const mesh = new Mesh(
    new SphereGeometry(2500, 24, 16),
    new ShaderMaterial({
      uniforms,
      side: BackSide,
      depthWrite: false,
      vertexShader: `
varying vec3 v;
void main() {
  v = position;
  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.);
}`,
      fragmentShader: `
uniform float eyeHeight;
varying vec3 v;
${NOISE}${SKY}
float cloud(vec2 p) {
  return noise(p) * .5 + noise(p * 2.1) * .27 + noise(p * 4.3) * .15 + noise(p * 8.7) * .08;
}
void main() {
  vec3 d = normalize(v);
  float up = max(d.y, 0.);
  vec3 c = clearSky(d);
  // Below its edge the ground hides them, but for a trace in the wet road.
  if (d.y > -eyeHeight / ${float(GROUND_REACH)}) {
    c += ${COLOR.skyGlow} * .035 * exp(-up * 8.)
      * smoothstep(.45, .8, cloud(vec2(atan(d.x, -d.z) * 3., up * 17.)));
  }
  gl_FragColor = vec4(belowHorizon(c, d) + (random(gl_FragCoord.xy) - .5) / 220., 1.);
  ${FINISH}
}`,
    }),
  );
  mesh.frustumCulled = false;
  // After the buildings: where they stand, the sky need not be worked out.
  mesh.renderOrder = 2;
  return mesh;
}
