/**
 * Shapes and material that all places share. All their shapes become one mesh,
 * so four places cost the same draw calls as one. What moves with time is an
 * extra, a mesh of its own.
 *
 * The contract of a place is in `architecture.md`, "Scene modules".
 */
import {
  BufferGeometry,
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
import { ATLAS_SIZE, createAtlas, drawAtlas, fontLoaded } from "./atlas.js";

const BEVEL = 0.07;
/** How far a picture lies in front of its body. */
const IN_FRONT = 0.12;

/** What a shape is made of; the fragment shader tells them apart. */
const SATIN = 0;
const PICTURE = 1;
const LIGHT = 2;

/** Behind the last stop, so it never happens. */
const NEVER = [8, 9];
/** Before the first position, so it has always happened. */
const ALWAYS = [-9, -8];

/**
 * Where a shape stands: its middle on the plan, its height, and how far it is
 * turned, in radians. `tilt` turns it round z, x and y before that.
 * @typedef {{ x: number, y: number, height: number, turn?: number, tilt?: [number, number, number] }} Spot
 *
 * Between which positions of the camera it lies down, softly, and ends below the
 * ground; and between which it is uncovered, softly, along its own `uv.x`; a body
 * from its left side to its right one.
 * @typedef {{ lies?: [number, number], shown?: [number, number] }} Moves
 *
 * @typedef {import("three").BufferGeometry} Geometry
 *
 * @typedef {object} Place
 * @property {(import("./atlas.js").Area & { draw(context: CanvasRenderingContext2D): void })[]} atlas
 * @property {(use: typeof kit & { texture: import("three").Texture }) => Built} build
 *
 * @typedef {object} Built
 * @property {Geometry[]} shapes
 * @property {import("three").Object3D[]} [extras] at most three
 * @property {(moment: { position: number, time: number, rise: number }) => void} [update]
 *   moves the extras; `rise`, 0 to 1, is how high the places stand
 */

/**
 * A copy of the shape in its place, with what the material needs.
 * @param {Geometry} shape stays as it is, so it can be used again
 * @param {number[]} color
 * @param {number} look
 * @param {Spot} spot
 * @param {Moves} [moves]
 * @param {import("./atlas.js").Area} [area] of the atlas, for a picture
 */
function put(shape, color, look, spot, { lies, shown } = {}, area) {
  const { x, y, height, turn = 0, tilt } = spot;
  const source = shape.index ? shape.toNonIndexed() : shape;
  const { count } = source.attributes.position;
  const geometry = new BufferGeometry();
  for (const name of ["position", "normal", "uv"]) {
    geometry.setAttribute(name, source.attributes[name].clone());
  }
  const { uv } = geometry.attributes;
  const fill = (name, valuesAt) => {
    const values = Array.from({ length: count }, (_, i) => valuesAt(i));
    const size = values[0].length;
    geometry.setAttribute(
      name,
      new Float32BufferAttribute(values.flat(), size),
    );
  };
  fill("color", () => color);
  fill("look", () => [look]);
  fill("lies", () => lies ?? NEVER);
  // How far along the shape a point is, and when it is uncovered.
  fill("shown", (i) => (shown ? [uv.getX(i), ...shown] : [-1, ...ALWAYS]));
  if (area) {
    for (let i = 0; i < count; i++) {
      uv.setXY(
        i,
        (area.x + uv.getX(i) * area.width) / ATLAS_SIZE,
        1 - (area.y + (1 - uv.getY(i)) * area.height) / ATLAS_SIZE,
      );
    }
  }
  if (tilt) geometry.rotateZ(tilt[0]).rotateX(tilt[1]).rotateY(tilt[2]);
  return geometry.rotateY(turn).translate(x, height, -y);
}

/** What `build(kit)` of a place gets. */
export const kit = {
  /**
   * A body with round corners. `depth` goes backwards from its front.
   * `small`: fewer triangles, for bodies that are never close.
   * @param {{ width: number, height: number, depth: number, radius: number, small?: boolean }} size
   * @param {number[]} color
   * @param {Spot} spot
   * @param {Moves} [moves]
   */
  body({ width, height, depth, radius, small }, color, spot, moves) {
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
      bevelSegments: small ? 1 : 2,
      curveSegments: small ? 3 : 6,
    });
    geometry.translate(0, 0, -depth);
    // `shown` follows it. On the side walls three.js makes it run upwards.
    const { position, uv } = geometry.attributes;
    for (let i = 0; i < uv.count; i++) {
      uv.setX(i, position.getX(i) / (width + 2 * BEVEL) + 0.5);
    }
    return put(geometry, color, SATIN, spot, moves);
  },

  /**
   * An area of the atlas, just in front of a body on the same spot. Like every
   * shape it is seen from the front only.
   * @param {{ width: number, height: number }} size
   * @param {import("./atlas.js").Area} area
   * @param {Spot} spot
   * @param {Moves} [moves]
   */
  picture({ width, height }, area, spot, moves) {
    const { x, y, turn = 0 } = spot;
    const inFront = {
      ...spot,
      x: x + Math.sin(turn) * IN_FRONT,
      y: y - Math.cos(turn) * IN_FRONT,
    };
    const sheet = new PlaneGeometry(width, height);
    return put(sheet, [1, 1, 1], PICTURE, inFront, moves, area);
  },

  /**
   * Any shape, in the same satin material as the bodies.
   * @param {Geometry} geometry
   * @param {number[]} color
   * @param {Spot} spot
   * @param {Moves} [moves]
   */
  solid: (geometry, color, spot, moves) =>
    put(geometry, color, SATIN, spot, moves),

  /**
   * Any shape, glowing evenly: brighter than its colour and without shading.
   * @param {Geometry} geometry
   * @param {number[]} color
   * @param {Spot} spot
   * @param {Moves} [moves]
   */
  light: (geometry, color, spot, moves) =>
    put(geometry, color, LIGHT, spot, moves),
};

const VERTEX = `
attribute vec3 color, shown;
attribute vec2 lies;
attribute float look;
uniform float placesRise, progress;
varying vec3 w;
varying vec3 n;
varying vec2 q;
varying vec3 c0;
varying float material, above;
varying vec2 cover;
void main() {
  q = uv;
  c0 = color;
  material = look;
  // Covered or uncovered in full is well past the ends: at the edges of a shape
  // rounding would leave speckles.
  float part = smoothstep(shown.y, shown.z, progress);
  cover = vec2(shown.x, part <= 0. ? -2. : part < 1. ? part : 2.);
  n = mat3(modelMatrix) * normal;
  float lying = smoothstep(lies.x, lies.y, progress);
  // The last of a place goes under the ground, or it would vanish as a flat trace.
  float under = max(lying * .5, max(0., .05 - placesRise));
  float y = position.y * placesRise * (1. - lying) - under;
  // Others are never cut: at their edges rounding would cost pixels.
  above = under > 0. ? y : 1.;
  vec4 p = modelMatrix * vec4(position.x, y, position.z, 1.);
  w = p.xyz;
  gl_Position = projectionMatrix * viewMatrix * p;
}`;

const FRAGMENT = `
uniform sampler2D atlas;
uniform float gild;
varying vec3 w;
varying vec3 n;
varying vec2 q;
varying vec3 c0;
varying float material, above;
varying vec2 cover;
${SKY}${HAZE}
void main() {
  // What has sunk into the ground would stand above it in the wet road.
  if (cover.x >= cover.y || above < 0.) discard;
  vec3 c;
  if (material > 1.5) {
    c = c0 * 1.5;
  } else if (material > .5) {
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
  c = mix(c, ${COLOR.gold} * .7, gild);
  gl_FragColor = vec4(inHaze(c, w), 1.);
  ${FINISH}
}`;

/**
 * @param {Place[]} places
 * @param {Record<string, { value: any }>} uniforms gets `atlas`
 */
export function createPlaces(places, uniforms) {
  const picture = createAtlas();
  const texture = new CanvasTexture(picture);
  texture.colorSpace = SRGBColorSpace;
  texture.anisotropy = 8;
  texture.minFilter = LinearMipmapLinearFilter;
  uniforms.atlas = { value: texture };
  const built = places.map((place) => place.build({ ...kit, texture }));
  const mesh = new Mesh(
    mergeGeometries(built.flatMap(({ shapes }) => shapes)),
    new ShaderMaterial({
      uniforms,
      vertexShader: VERTEX,
      fragmentShader: FRAGMENT,
    }),
  );
  mesh.frustumCulled = false;
  return {
    /** All shapes of all places. */
    mesh,
    extras: built.flatMap(({ extras = [] }) => extras),
    /** @param {{ position: number, time: number, rise: number }} moment */
    moveExtras(moment) {
      for (const place of built) place.update?.(moment);
    },
    /** Once, before the first frame. */
    async drawPictures() {
      await fontLoaded();
      drawAtlas(picture, places);
      texture.needsUpdate = true;
    },
  };
}
