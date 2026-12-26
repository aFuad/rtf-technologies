/**
 * Design and branding: a tower that is a pencil draws a line into the sky;
 * beside it a board with type and colours.
 * The contract of a place is in `architecture.md`, "Scene modules".
 */
import {
  BoxGeometry,
  Color,
  CubicBezierCurve3,
  CylinderGeometry,
  LineCurve3,
  MathUtils,
  Mesh,
  MeshBasicMaterial,
  SphereGeometry,
  TubeGeometry,
  Vector3,
} from "three";
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";
import { PALETTE, PICTURE } from "../palette.js";
import { AREAS, LETTERS, pen } from "./atlas.js";

const PENCIL = { x: 34.8, y: 76 };
const SHAFT = 12.2;
/** Where the line begins. */
const TIP = SHAFT + 4;
/** Where it ends, seen from there. */
const END = { x: 16.5, y: -1.6 };
/** From the end of the line to each of its two handles. */
const REACH = new Vector3(3.4, 2.5, 0);
const BOARD = { x: 46.2, y: 76.5, height: 5.4 };

/** Between which positions the line is drawn, and then its handles grow. */
const LINE_DRAWN = [2.5, 2.9];
const HANDLES_GROW = [2.9, 2.97];

function drawBoard(context) {
  const { box, dot } = pen(context);
  box(0, 0, 720, 480, PICTURE.board);
  context.fillStyle = PICTURE.paperLight;
  context.font = `${LETTERS}, sans-serif`;
  context.fillText("Aa", 34, 342);
  PICTURE.swatches.forEach((color, index) =>
    box(520, index * 120, 200, 120, color),
  );
  box(40, 392, 400, 8, PICTURE.accent);
  for (const x of [140, 330]) dot(x, 396, 17, PICTURE.paperLight);
}

function pencil({ solid }) {
  const { gold, goldLight, ivory, ink } = PALETTE;
  // Six flat sides, each evenly lit.
  const shaft = new CylinderGeometry(1.75, 1.75, SHAFT, 6).toNonIndexed();
  shaft.rotateY(0.3).computeVertexNormals();
  const ring = new CylinderGeometry(1.8, 1.8, 1.1, 24);
  const wood = new CylinderGeometry(0.42, 1.72, 3, 24);
  const lead = new CylinderGeometry(0.02, 0.42, 1, 24);
  return [
    solid(shaft, gold, { ...PENCIL, height: SHAFT / 2 }),
    solid(ring, goldLight, { ...PENCIL, height: 1.2 }),
    solid(wood, ivory, { ...PENCIL, height: SHAFT + 1.5 }),
    solid(lead, ink, { ...PENCIL, height: SHAFT + 3.5 }),
  ];
}

function line({ light }) {
  const curve = new CubicBezierCurve3(
    new Vector3(),
    new Vector3(5.5, 5.4, 0),
    new Vector3(8.5, -7.5, 0),
    new Vector3(END.x, END.y, 0),
  );
  return light(
    new TubeGeometry(curve, 60, 0.13, 6),
    PALETTE.goldLight,
    { ...PENCIL, height: TIP },
    { shown: LINE_DRAWN },
  );
}

/** The point at the end of the line with its two handles, as one mesh. */
function createHandles({ light }) {
  const { goldLight, ivory } = PALETTE;
  const back = REACH.clone().negate();
  const middle = { x: 0, y: 0, height: 0 };
  const bar = new TubeGeometry(new LineCurve3(back, REACH), 1, 0.05, 6);
  const knob = new SphereGeometry(0.3, 12, 8);
  const geometry = mergeGeometries([
    light(bar, goldLight, middle),
    light(new BoxGeometry(0.84, 0.84, 0.2), ivory, middle),
    ...[REACH, back].map(({ x, y }) =>
      light(knob, goldLight, { x, y: 0, height: y }),
    ),
  ]);
  return new Mesh(
    geometry,
    // As bright as `light` in the kit.
    new MeshBasicMaterial({
      vertexColors: true,
      color: new Color(1.5, 1.5, 1.5),
    }),
  );
}

export const design = {
  atlas: [{ ...AREAS.board, draw: drawBoard }],

  /** @type {import("./kit.js").Place["build"]} */
  build(kit) {
    const { body, picture } = kit;
    const handles = createHandles(kit);
    return {
      shapes: [
        ...pencil(kit),
        line(kit),
        body(
          { width: 15, height: 10.2, depth: 2.4, radius: 0.2 },
          PALETTE.gold,
          BOARD,
        ),
        picture({ width: 14.4, height: 9.6 }, AREAS.board, BOARD),
      ],
      extras: [handles],
      update({ position, rise }) {
        const size = MathUtils.smoothstep(position, ...HANDLES_GROW);
        handles.visible = size > 0;
        handles.scale.set(size, size * rise, size);
        handles.position.set(PENCIL.x + END.x, (TIP + END.y) * rise, -PENCIL.y);
      },
    };
  },
};
