/**
 * The one 1024 x 1024 picture on all places, drawn in code. Every place draws
 * its own areas; where they lie is fixed here, so that nobody overlaps.
 *
 * @typedef {object} Area in pixels from the upper left corner
 * @property {number} x
 * @property {number} y
 * @property {number} width
 * @property {number} height
 */
import { PICTURE } from "../palette.js";

export const ATLAS_SIZE = 1024;

export const AREAS = {
  webPage: { x: 0, y: 0, width: 720, height: 504 },
  phone: { x: 724, y: 0, width: 300, height: 650 },
  paperWithTable: { x: 724, y: 656, width: 146, height: 192 },
  paper: { x: 874, y: 656, width: 146, height: 192 },
  board: { x: 0, y: 508, width: 720, height: 480 },
  servers: { x: 724, y: 852, width: 300, height: 172 },
  /** The part of the web page that the computers at IT show. Drawn by `web.js`. */
  smallPage: { x: 24, y: 116, width: 680, height: 370 },
};

/** For letters in the picture, as a canvas wants it. */
export const LETTERS = "640 330px Geologica";
/** So long the picture waits for the font, in milliseconds. */
const LONGEST_WAIT = 2000;

/** Ends in any case: without the font, letters are drawn in a system font. */
export function fontLoaded() {
  return Promise.race([
    document.fonts.load(LETTERS).catch(() => {}),
    new Promise((done) => setTimeout(done, LONGEST_WAIT)),
  ]);
}

/** Short names for the shapes that the pictures consist of. */
export function pen(context) {
  const box = (x, y, width, height, color, radius = 0) => {
    context.fillStyle = color;
    context.beginPath();
    context.roundRect(x, y, width, height, radius);
    context.fill();
  };
  const dot = (x, y, radius, color) => {
    context.fillStyle = color;
    context.beginPath();
    context.arc(x, y, radius, 0, 7);
    context.fill();
  };
  /** Hills under a low sun: a photograph without a subject. */
  const landscape = (x, y, width, height) => {
    context.save();
    context.beginPath();
    context.rect(x, y, width, height);
    context.clip();
    const sky = context.createLinearGradient(0, y, 0, y + height);
    sky.addColorStop(0, PICTURE.dusk);
    sky.addColorStop(1, PICTURE.dawn);
    context.fillStyle = sky;
    context.fillRect(x, y, width, height);
    dot(x + width * 0.68, y + height * 0.42, height * 0.15, PICTURE.paperLight);
    context.fillStyle = PICTURE.hill;
    context.beginPath();
    context.moveTo(x, y + height);
    context.lineTo(x + width * 0.3, y + height * 0.42);
    context.lineTo(x + width * 0.52, y + height * 0.78);
    context.lineTo(x + width * 0.68, y + height * 0.6);
    context.lineTo(x + width, y + height);
    context.fill();
    context.restore();
  };
  return { box, dot, landscape };
}

/** An empty picture. `drawAtlas` fills it once the font is there. */
export function createAtlas() {
  const canvas = document.createElement("canvas");
  canvas.width = canvas.height = ATLAS_SIZE;
  return canvas;
}

/**
 * @param {HTMLCanvasElement} canvas
 * @param {{ atlas: (Area & { draw(context: CanvasRenderingContext2D): void })[] }[]} places
 *   each `draw` works in pixels of its own area
 */
export function drawAtlas(canvas, places) {
  const context = canvas.getContext("2d");
  context.fillRect(0, 0, ATLAS_SIZE, ATLAS_SIZE);
  for (const { x, y, draw } of places.flatMap(({ atlas }) => atlas)) {
    context.save();
    context.translate(x, y);
    draw(context);
    context.restore();
  }
}
