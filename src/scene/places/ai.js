/**
 * AI: a tangle of papers flies to a dark building with a lit spark, and on its
 * other side the same papers hang in straight rows, each with its marked entry.
 * The contract of a place is in `architecture.md`, "Scene modules".
 */
import {
  AdditiveBlending,
  ExtrudeGeometry,
  MathUtils,
  Mesh,
  MeshBasicMaterial,
  PlaneGeometry,
  Shape,
  ShapeGeometry,
} from "three";
import { randomFrom } from "../city/plan.js";
import { PALETTE, PICTURE } from "../palette.js";
import { AREAS, ATLAS_SIZE, pen } from "./atlas.js";

const MIDDLE = { x: 28.6, y: 46.5 };
const TURN = 0.42;
const PAPER = { width: 1.75, height: 2.3 };

const TANGLE = 30;
/** Papers in the tangle, and the one that flies, are a little smaller. */
const LOOSE = 0.92;

const COLUMNS = 3;
const ROWS = 4;
const SORTED = COLUMNS * ROWS;
/** Between which positions the rows fill, paper by paper. */
const ROWS_FILL = [1.45, 1.92];
/** Out of the way before the camera comes past. The building stays. */
const LIES = [2.15, 2.45];

/** Nothing moves by itself farther than this from the stop. */
const NEAR = 0.1;
const STOP = 2;
/** Seconds for one paper: it flies in, then a sorted one lights up. */
const ROUND = 4;
const FLIGHT = 0.45; // as a share of the round
/** On the screen this makes the paper about 30% brighter. */
const BRIGHTER = 0.13;

/** How close to its middle the star's curves bend. More makes it fatter. */
const SLIM = 0.063;

/** A spot `along` the front of the building from its middle, and before it. */
function spotAt(along, before, height) {
  const across = Math.cos(TURN);
  const back = Math.sin(TURN);
  return {
    x: MIDDLE.x + across * along + back * before,
    y: MIDDLE.y + back * along - across * before,
    height,
    turn: TURN,
  };
}

/** Column by column from the building, each from the top. */
function sortedSpot(index) {
  const column = Math.floor(index / ROWS);
  const row = ROWS - 1 - (index % ROWS);
  return spotAt(5.7 + column * 2.15, 0.5, 1.9 + row * 2.7);
}

/** A paper full of lines, with a marked entry or without. */
function drawPaper(context, marked) {
  const { box } = pen(context);
  box(0, 0, 146, 192, PICTURE.paperLight);
  box(16, 18, marked ? 70 : 96, 14, PICTURE.ink);
  [112, 104, 114, 88, 110, 96, 60].forEach((width, line) =>
    box(16, 48 + line * 17, width, 6, PICTURE.text),
  );
  if (marked) box(100, 16, 28, 18, PICTURE.accent);
}

/** A star with four long points, one curve from each to the next. */
function spark(size) {
  const point = (quarter, share) => [
    Math.sin((quarter * Math.PI) / 2) * size * share,
    Math.cos((quarter * Math.PI) / 2) * size * share,
  ];
  const shape = new Shape();
  shape.moveTo(...point(0, 1));
  for (let i = 0; i < 4; i++) {
    shape.bezierCurveTo(
      ...point(i, SLIM),
      ...point(i + 1, SLIM),
      ...point(i + 1, 1),
    );
  }
  return new ShapeGeometry(shape, 16);
}

function block() {
  const shape = new Shape();
  shape.moveTo(-3.6, 0);
  shape.lineTo(3.6, 0);
  shape.lineTo(3.6, 12);
  shape.lineTo(-3.6, 12);
  const geometry = new ExtrudeGeometry(shape, {
    depth: 3.2,
    bevelSize: 0.08,
    bevelThickness: 0.08,
    bevelSegments: 1,
  });
  return geometry.translate(0, 0, -3.2);
}

/** Wilder and wider with the distance from the building. */
function tangle(picture) {
  const random = randomFrom(5);
  const size = { width: PAPER.width * LOOSE, height: PAPER.height * LOOSE };
  const shapes = [];
  for (let index = 0; index < TANGLE; index++) {
    const far = ((index + 0.5) / TANGLE) ** 0.8;
    const height = 5.6 + (random() - 0.5) * (1.2 + far * 10);
    if (height < 0.8) continue;
    const spot = spotAt(-4.6 - far * 10.5, random() * 4 - 1, height);
    const z = (random() - 0.5) * 2.8 * Math.min(1, far * 1.6 + 0.15);
    const x = (random() - 0.5) * 1.3 * far;
    const y = (random() - 0.5) * 1.5 * far;
    const area = index % 2 ? AREAS.paperWithTable : AREAS.paper;
    // Once for each side.
    for (const tilt of [
      [z, x, y],
      [-z, -x, y + Math.PI],
    ]) {
      shapes.push(picture(size, area, { ...spot, tilt }, { lies: LIES }));
    }
  }
  return shapes;
}

/** A paper of its own, for the two that change with time. */
function movingPaper(texture, scale, options) {
  const geometry = new PlaneGeometry(PAPER.width * scale, PAPER.height * scale);
  const { uv } = geometry.attributes;
  const { x, y, width, height } = AREAS.paperWithTable;
  for (let i = 0; i < uv.count; i++) {
    uv.setXY(
      i,
      (x + uv.getX(i) * width) / ATLAS_SIZE,
      1 - (y + (1 - uv.getY(i)) * height) / ATLAS_SIZE,
    );
  }
  const paper = new Mesh(
    geometry,
    new MeshBasicMaterial({ map: texture, transparent: true, ...options }),
  );
  paper.rotation.y = TURN;
  // Both reach the graphics chip with the unseen first frames, wherever they are.
  paper.frustumCulled = false;
  return paper;
}

function place(mesh, { x, y, height }) {
  mesh.position.set(x, height, -y);
}

export const ai = {
  atlas: [
    {
      ...AREAS.paperWithTable,
      draw: (context) => drawPaper(context, true),
    },
    { ...AREAS.paper, draw: (context) => drawPaper(context, false) },
  ],

  /** @type {import("./kit.js").Place["build"]} */
  build({ picture, solid, light, texture }) {
    const { gold, goldLight, ink } = PALETTE;
    const body = ink.map((value) => value * 2.2);
    const side = new PlaneGeometry(0.34, 7.6);
    const shapes = [
      solid(block(), body, spotAt(0, 0, 0.1)),
      light(spark(3), goldLight, spotAt(-0.35, 0.14, 7)),
      light(spark(1.15), goldLight, spotAt(2.1, 0.14, 9.9)),
      light(side, goldLight, spotAt(-3.25, 0.1, 5.8)),
      light(side, goldLight, spotAt(3.25, 0.1, 5.8)),
      light(new PlaneGeometry(6.84, 0.16), gold, spotAt(0, 0.12, 11.7)),
      ...tangle(picture),
    ];
    const [start, end] = ROWS_FILL;
    const each = (end - start) / SORTED;
    for (let index = 0; index < SORTED; index++) {
      const from = start + index * each;
      shapes.push(
        picture(PAPER, AREAS.paperWithTable, sortedSpot(index), {
          lies: LIES,
          shown: [from, from + each],
        }),
      );
    }

    const loose = movingPaper(texture, LOOSE);
    const shine = movingPaper(texture, 1, {
      blending: AdditiveBlending,
      depthWrite: false,
    });
    return {
      shapes,
      extras: [loose, shine],
      update({ position, time, rise }) {
        // Fades with the distance from the stop, so that nothing pops up.
        const near = Math.min(1, (NEAR - Math.abs(position - STOP)) * 30);
        const round = Math.floor(time / ROUND);
        const part = time / ROUND - round;
        const flown = Math.min(1, part / FLIGHT);
        loose.visible = near > 0 && flown < 1;
        shine.visible = near > 0 && flown === 1;
        if (loose.visible) {
          const way = MathUtils.smoothstep(flown, 0, 1);
          const height = 5.8 + 0.5 * Math.sin(flown * Math.PI);
          place(loose, spotAt(-6.2 + way * 3, 0.45, height * rise));
          loose.rotation.z = (1 - way) * 0.5;
          loose.material.opacity =
            near * Math.min(1, flown * 6, (1 - flown) * 6);
        }
        if (shine.visible) {
          const spot = sortedSpot(round % SORTED);
          place(shine, {
            ...spot,
            // Just in front of the paper that it lights up.
            x: spot.x + Math.sin(TURN) * 0.15,
            y: spot.y - Math.cos(TURN) * 0.15,
            height: spot.height * rise,
          });
          const lit = (part - FLIGHT) / (1 - FLIGHT);
          shine.material.opacity = near * BRIGHTER * Math.sin(lit * Math.PI);
        }
      },
    };
  },
};
