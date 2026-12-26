/**
 * Shapes and material that all places share. Everything becomes one mesh, so
 * four places cost the same draw calls as one.
 *
 * Built so far: what the web place needs. Glowing signs, lying down (`lowers`),
 * `extra` and `update()` come with the places that use them.
 */
import {
  CanvasTexture,
  ExtrudeGeometry,
  Float32BufferAttribute,
  LinearMipmapLinearFilter,
  Mesh,
  PlaneGeometry,
  ShaderMaterial,
  Shape,
  SRGBColorSpace,
} from "three";
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";
import { COLOR, FINISH, HAZE, SKY } from "../shader-parts.js";
import { ATLAS_SIZE, drawAtlas } from "./atlas.js";

const BEVEL = 0.07;
/** How far a picture lies in front of its body. */
const IN_FRONT = 0.12;

/**
 * Where a shape stands: its middle on the plan, its height, and how far it is
 * turned, in radians.
 * @typedef {{ x: number, y: number, height: number, turn: number }} Spot
 */

/** Adds what the material needs, and puts the shape in its place. */
function put(shape, color, picture, { x, y, height, turn }) {
  const geometry = shape.index ? shape.toNonIndexed() : shape;
  const { count } = geometry.attributes.position;
  const fill = (name, values) =>
    geometry.setAttribute(
      name,
      new Float32BufferAttribute(
        Array.from({ length: count }, () => values).flat(),
        values.length,
      ),
    );
  fill("color", color);
  fill("picture", [picture ? 1 : 0]);
  geometry.rotateY(turn);
  geometry.translate(x, height, -y);
  return geometry;
}

/** What `build(kit)` of a place gets. */
export const kit = {
  /**
   * A body with round corners. `depth` goes backwards from its front.
   * @param {{ width: number, height: number, depth: number, radius: number }} size
   * @param {number[]} color
   * @param {Spot} spot
   */
  body({ width, height, depth, radius }, color, spot) {
    const x = width / 2;
    const y = height / 2;
    const shape = new Shape();
    shape.moveTo(-x + radius, -y);
    shape.lineTo(x - radius, -y);
    shape.quadraticCurveTo(x, -y, x, -y + radius);
    shape.lineTo(x, y - radius);
    shape.quadraticCurveTo(x, y, x - radius, y);
    shape.lineTo(-x + radius, y);
    shape.quadraticCurveTo(-x, y, -x, y - radius);
    shape.lineTo(-x, -y + radius);
    shape.quadraticCurveTo(-x, -y, -x + radius, -y);
    const geometry = new ExtrudeGeometry(shape, {
      depth,
      bevelSize: BEVEL,
      bevelThickness: BEVEL,
      bevelSegments: 2,
      curveSegments: 6,
    });
    geometry.translate(0, 0, -depth);
    return put(geometry, color, false, spot);
  },

  /**
   * An area of the atlas, just in front of a body on the same spot.
   * @param {{ width: number, height: number }} size
   * @param {import("./atlas.js").Area} area
   * @param {Spot} spot
   */
  picture({ width, height }, area, spot) {
    const geometry = new PlaneGeometry(width, height);
    const { uv } = geometry.attributes;
    for (let index = 0; index < uv.count; index++) {
      uv.setXY(
        index,
        (area.x + uv.getX(index) * area.width) / ATLAS_SIZE,
        1 - (area.y + (1 - uv.getY(index)) * area.height) / ATLAS_SIZE,
      );
    }
    return put(geometry, [1, 1, 1], true, {
      ...spot,
      x: spot.x + Math.sin(spot.turn) * IN_FRONT,
      y: spot.y - Math.cos(spot.turn) * IN_FRONT,
    });
  },
};

const VERTEX = `
attribute vec3 color;
attribute float picture;
uniform float placesRise;
varying vec3 w;
varying vec3 n;
varying vec2 q;
varying vec3 c0;
varying float shows;
void main() {
  q = uv;
  c0 = color;
  shows = picture;
  n = mat3(modelMatrix) * normal;
  vec4 p = modelMatrix * vec4(position.x, position.y * placesRise, position.z, 1.);
  w = p.xyz;
  gl_Position = projectionMatrix * viewMatrix * p;
}`;

const FRAGMENT = `
uniform sampler2D atlas;
varying vec3 w;
varying vec3 n;
varying vec2 q;
varying vec3 c0;
varying float shows;
${SKY}${HAZE}
void main() {
  vec3 c;
  if (shows > .5) {
    c = texture2D(atlas, q).rgb;
    c = (c * c * .25 + c * .85) * .95;
  } else {
    // Satin: a soft sky above, one broad light, and the street from below.
    vec3 N = normalize(n), R = reflect(normalize(w - cameraPosition), N);
    float sky = smoothstep(-.2, .7, R.y);
    float light = pow(max(dot(R, normalize(vec3(-.55, .35, .75))), 0.), 7.);
    c = c0 * (.13 + .50 * sky * sky + 1.15 * light + .30 * max(dot(N, normalize(vec3(-.4, .3, .86))), 0.));
    c += c0 * ${COLOR.street} * exp(-abs(w.y) * .4) * .5;
  }
  gl_FragColor = vec4(inHaze(c, w), 1.);
  ${FINISH}
}`;

/**
 * All places as one mesh.
 * @param {{ atlas: any[], build(use: typeof kit): { shapes: import("three").BufferGeometry[] } }[]} places
 * @param {Record<string, { value: any }>} uniforms
 */
export function createPlaces(places, uniforms) {
  const texture = new CanvasTexture(drawAtlas(places));
  texture.colorSpace = SRGBColorSpace;
  texture.anisotropy = 8;
  texture.minFilter = LinearMipmapLinearFilter;
  uniforms.atlas = { value: texture };
  const mesh = new Mesh(
    mergeGeometries(places.flatMap((place) => place.build(kit).shapes)),
    new ShaderMaterial({
      uniforms,
      vertexShader: VERTEX,
      fragmentShader: FRAGMENT,
    }),
  );
  mesh.frustumCulled = false;
  return mesh;
}
