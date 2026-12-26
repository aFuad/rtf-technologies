/**
 * IT support and networks: a tower of servers with a signal mast, joined by
 * lines of light to computers on the roofs around it.
 * The contract of a place is in `architecture.md`, "Scene modules".
 */
import {
  BoxGeometry,
  Color,
  CylinderGeometry,
  InstancedMesh,
  MathUtils,
  Matrix4,
  MeshBasicMaterial,
  QuadraticBezierCurve3,
  SphereGeometry,
  TorusGeometry,
  TubeGeometry,
  Vector3,
} from "three";
import { PALETTE, PICTURE } from "../palette.js";
import { AREAS, pen } from "./atlas.js";

const WIDTH = 6;
const DEPTH = 4.4;
const HEIGHT = 12.6;
const TOWER = { x: 82, y: 62, height: HEIGHT / 2, turn: -0.5 };
const MAST = { x: TOWER.x, y: TOWER.y + 1.5, turn: TOWER.turn };

/** x and y on the plan, and the height of the middle of the screen. */
const COMPUTERS = [
  [62.5, 49.5, 3.2],
  [71.5, 46.5, 2.7],
  [68.5, 58, 3.4],
  [60, 58, 3.6],
  [63, 75, 5.5],
  [85, 50, 2.6],
  [93, 64, 3],
  [84, 82, 3.6],
  [72, 88, 4.6],
  [56, 84, 5],
  [93, 74, 2.6],
];
/** All screens face this point, near the camera's stops. */
const FACED = { x: 56, y: 28 };

const POINTS_PER_LINK = 2;
/** Links a second: one takes about eight. */
const POINT_SPEED = 0.12;
/** Between which positions the points grow, and vanish again. */
const POINTS_GROW = [3.2, 3.45];
const POINTS_VANISH = [4.2, 4.45];

/** Eight units one above the other: six with bays and lamps, two plain. */
function drawServers(context) {
  const { box } = pen(context);
  const { rack, unit, slot, bay, lampOff, accent, paperLight } = PICTURE;
  box(0, 0, 300, 172, rack);
  for (let row = 0; row < 8; row++) {
    const y = 3 + row * 21;
    box(6, y, 288, 18, unit, 2);
    if (row % 4 === 3) {
      box(14, y + 4, 190, 10, slot);
      for (let i = 0; i < 3; i++) {
        box(214 + i * 24, y + 5, 16, 8, i ? accent : paperLight);
      }
      continue;
    }
    for (let i = 0; i < 11; i++) box(13 + i * 18, y + 3, 14, 12, bay);
    for (let i = 0; i < 4; i++) {
      const on = (row + i) % 3 ? paperLight : accent;
      const off = (row * 3 + i) % 4 === 1;
      box(218 + i * 18, y + 5, 11, 8, off ? lampOff : on);
    }
  }
}

function tower({ body, picture, light }) {
  const { goldLight, ink } = PALETTE;
  const { x, y, turn } = TOWER;
  // The middle of the side that is seen from the avenue.
  const side = {
    ...TOWER,
    x: x - Math.cos(turn) * (WIDTH / 2) - Math.sin(turn) * (DEPTH / 2),
    y: y - Math.sin(turn) * (WIDTH / 2) + Math.cos(turn) * (DEPTH / 2),
    turn: turn - Math.PI / 2,
  };
  const inner = HEIGHT - 0.5;
  const shapes = [
    body(
      { width: WIDTH, height: HEIGHT, depth: DEPTH, radius: 0.18 },
      ink.map((value) => value * 1.6),
      TOWER,
    ),
    picture({ width: WIDTH - 0.5, height: inner }, AREAS.servers, TOWER),
    picture({ width: DEPTH - 0.4, height: inner }, AREAS.servers, side),
    light(new CylinderGeometry(0.08, 0.14, 2.2, 8), goldLight, {
      ...MAST,
      height: HEIGHT + 1.1,
    }),
  ];
  for (const ring of [1, 2, 3]) {
    const wave = new TorusGeometry(ring * 0.95, 0.12, 6, 28, Math.PI / 2);
    wave.rotateZ(Math.PI / 4);
    shapes.push(light(wave, goldLight, { ...MAST, height: HEIGHT + 1.7 }));
  }
  return shapes;
}

/** A screen on its foot, on a dark roof of its own. */
function computer({ body, picture, solid }, [x, y, height]) {
  const { gold, goldLight, ink } = PALETTE;
  const spot = { x, y, height, turn: -Math.atan2(x - FACED.x, y - FACED.y) };
  const roof = height - 2.03;
  return [
    body(
      { width: 3.3, height: 2.2, depth: 0.16, radius: 0.12, small: true },
      goldLight,
      spot,
    ),
    picture({ width: 3.1, height: 2 }, AREAS.smallPage, spot),
    solid(new CylinderGeometry(0.12, 0.12, 1, 6), gold, {
      ...spot,
      height: height - 1.5,
    }),
    solid(new CylinderGeometry(0.75, 0.75, 0.1, 16), gold, {
      ...spot,
      height: height - 2,
    }),
    solid(new BoxGeometry(5, roof, 3.6), ink, { ...spot, height: roof / 2 }),
  ];
}

/** From the mast to a computer, the higher the farther it is. */
function linkTo([x, y, height]) {
  const top = new Vector3(MAST.x, HEIGHT + 0.3, -MAST.y);
  const end = new Vector3(x, height, -y);
  const middle = top.clone().add(end).multiplyScalar(0.5);
  middle.y += 2.6 + top.distanceTo(end) * 0.13;
  return new QuadraticBezierCurve3(top, middle, end);
}

export const it = {
  atlas: [{ ...AREAS.servers, draw: drawServers }],

  /** @type {import("./kit.js").Place["build"]} */
  build(kit) {
    const links = COMPUTERS.map(linkTo);
    const points = new InstancedMesh(
      new SphereGeometry(0.17, 10, 6),
      new MeshBasicMaterial({ color: new Color(4, 3.1, 2) }),
      links.length * POINTS_PER_LINK,
    );
    // Its shape alone says nothing about where the points are.
    points.frustumCulled = false;
    const matrix = new Matrix4();
    const at = new Vector3();
    return {
      shapes: [
        ...tower(kit),
        ...links.map((link) =>
          kit.light(new TubeGeometry(link, 22, 0.055, 5), PALETTE.gold, {
            x: 0,
            y: 0,
            height: 0,
          }),
        ),
        ...COMPUTERS.flatMap((spot) => computer(kit, spot)),
      ],
      extras: [points],
      update({ position, time, rise }) {
        const size =
          MathUtils.smoothstep(position, ...POINTS_GROW) *
          (1 - MathUtils.smoothstep(position, ...POINTS_VANISH));
        points.visible = size > 0;
        if (!points.visible) return;
        links.forEach((link, index) => {
          for (let i = 0; i < POINTS_PER_LINK; i++) {
            // Spread, so that no two links are in step.
            const start = 0.22 + i * 0.45 + index * 0.137;
            link.getPoint((start + time * POINT_SPEED) % 1, at);
            matrix.makeScale(size, size, size);
            matrix.setPosition(at.x, at.y * rise, at.z);
            points.setMatrixAt(index * POINTS_PER_LINK + i, matrix);
          }
        });
        points.instanceMatrix.needsUpdate = true;
      },
    };
  },
};
