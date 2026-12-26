/**
 * Web and mobile: a building that is a web page, and beside it one that is a
 * phone with the same page. Bars and a landscape, never words.
 * The contract of a place is in `architecture.md`, "Scene modules".
 */
import { PALETTE, PICTURE } from "../palette.js";
import { AREAS, pen } from "./atlas.js";

const { ink, paper, paperLight, accent, text, field, notch } = PICTURE;

const PAGE = { x: 67, y: 28.5, height: 5.6, turn: -0.3 };
const PHONE = { x: 57.6, y: 21.2, height: 5, turn: -0.36 };
/** Out of the way before the camera comes past. */
const MOVES = { lies: [3.1, 3.5] };

/** Lines of text, as bars. */
function lines({ box }, x, y, step, widths, height) {
  widths.forEach((width, index) =>
    box(x, y + index * step, width, height, text),
  );
}

function drawPage(context) {
  const draw = pen(context);
  const { box, dot, landscape } = draw;
  box(0, 0, 720, 504, paper);
  box(0, 0, 720, 54, ink);
  for (let i = 0; i < 3; i++) dot(30 + i * 26, 27, 8, i ? text : accent);
  box(130, 14, 440, 26, field, 13);
  box(30, 78, 96, 20, ink);
  for (let i = 0; i < 4; i++) box(400 + i * 76, 82, 54, 12, text);
  landscape(30, 122, 384, 214);
  box(442, 132, 248, 30, ink);
  box(442, 172, 196, 30, ink);
  lines(draw, 442, 222, 20, [240, 226, 170], 9);
  box(442, 290, 136, 44, accent, 5);
  for (let i = 0; i < 3; i++) {
    const x = 30 + i * 226;
    box(x, 362, 208, 112, paperLight);
    landscape(x + 12, 374, 76, 88);
    box(x + 100, 380, 92, 14, ink);
    lines(draw, x + 100, 406, 18, [84, 60], 8);
  }
}

function drawPhone(context) {
  const draw = pen(context);
  const { box, landscape } = draw;
  box(0, 0, 300, 650, paper);
  box(0, 0, 300, 44, ink);
  box(110, 12, 80, 18, notch, 9);
  box(22, 64, 70, 18, ink);
  for (let i = 0; i < 3; i++) box(244, 64 + i * 8, 34, 4, ink);
  landscape(22, 100, 256, 190);
  box(22, 310, 230, 24, ink);
  box(22, 342, 170, 24, ink);
  lines(draw, 22, 386, 18, [250, 236, 170], 8);
  box(22, 452, 256, 50, accent, 6);
  for (const x of [22, 156]) {
    box(x, 524, 122, 94, paperLight);
    landscape(x + 10, 534, 102, 50);
  }
  box(100, 632, 100, 6, ink, 3);
}

export const web = {
  atlas: [
    { ...AREAS.webPage, draw: drawPage },
    { ...AREAS.phone, draw: drawPhone },
  ],
  /** @param {typeof import("./kit.js").kit} kit */
  build: ({ body, picture }) => ({
    shapes: [
      body(
        { width: 14.6, height: 10.4, depth: 2.4, radius: 0.35 },
        PALETTE.gold,
        PAGE,
        MOVES,
      ),
      picture({ width: 14, height: 9.8 }, AREAS.webPage, PAGE, MOVES),
      body(
        { width: 4.7, height: 9.6, depth: 0.9, radius: 0.75 },
        PALETTE.goldLight,
        PHONE,
        MOVES,
      ),
      picture({ width: 4.2, height: 9.1 }, AREAS.phone, PHONE, MOVES),
    ],
  }),
};
