/**
 * The flicker test (NFR-12; `architecture.md`, "Against flicker").
 *
 *   npm run flicker                     390 x 844 at medium and lowest quality
 *   npm run flicker -- 1024x768@1       another window and pixel ratio, for
 *                                       information only
 *
 * The camera moves in tiny steps with time frozen. Every frame is compared with
 * the same frame drawn three times as fine. A pixel jumps if its difference
 * changes by more than 24 of 255 from one frame to the next.
 */
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { chromium } from "@playwright/test";
import { LEVELS } from "../src/scene/quality.js";
import { buildSite } from "./build.mjs";
import { startServer } from "./serve.mjs";

/**
 * Opening, the descent with the hill rising from .54 to .74, every place and
 * half-way between them, the hill sinking at 4.36, the city turning to gold.
 */
const POSITIONS = [
  0, 0.45, 0.54, 0.58, 0.64, 0.7, 0.74, 0.85, 1, 1.5, 2, 2.5, 3, 3.5, 4, 4.36,
  4.5, 4.8,
];
const STEP = 1 / 4000;
const FRAMES = 4;
const FINER = 3;
const JUMP = 24;
/** In percent of the window's pixels. */
const LIMIT = 2;
const PHONE = { width: 390, height: 844, ratio: LEVELS.medium.pixelRatio };

/**
 * Runs in the page. Share of the pixels that jump, in percent.
 * @param {{ position: number, level: string, step: number, frames: number, finer: number, jump: number }} test
 */
function measure({ position, level, step, frames, finer, jump }) {
  const { inspect } = window.sceneAccess.scene;
  const canvas = document.querySelector("canvas");
  const gl = canvas.getContext("webgl2");
  /** Brightness of each pixel as the visitor gets it, averaged if finer. */
  const brightness = (at, enlarge) => {
    inspect.draw({ position: at, time: 0, level, enlarge });
    const { width, height } = canvas;
    const pixels = new Uint8Array(width * height * 4);
    gl.readPixels(0, 0, width, height, gl.RGBA, gl.UNSIGNED_BYTE, pixels);
    const columns = width / enlarge;
    const result = new Float32Array((columns * height) / enlarge);
    for (let y = 0; y < height; y++) {
      const row = Math.floor(y / enlarge) * columns;
      for (let x = 0; x < width; x++) {
        const i = (y * width + x) * 4;
        result[row + Math.floor(x / enlarge)] +=
          (0.3 * pixels[i] + 0.6 * pixels[i + 1] + 0.1 * pixels[i + 2]) /
          enlarge ** 2;
      }
    }
    return result;
  };

  let before;
  let jumps = 0;
  let compared = 0;
  for (let frame = 0; frame < frames; frame++) {
    const at = position + frame * step;
    const fine = brightness(at, finer);
    const difference = brightness(at, 1).map((value, i) => value - fine[i]);
    before?.forEach((value, i) => {
      compared++;
      if (Math.abs(difference[i] - value) > jump) jumps++;
    });
    before = difference;
  }
  return (100 * jumps) / compared;
}

/** Opens the site with the 3D standing still. */
async function openScene(browser, url, { width, height, ratio }) {
  const page = await browser.newPage({
    viewport: { width, height },
    deviceScaleFactor: ratio,
  });
  const access = fileURLToPath(new URL("scene-access.js", import.meta.url));
  await page.addInitScript({ path: access });
  await page.goto(new URL("?view=3d", url).href);
  await page.waitForSelector('html[data-view="3d"]', { timeout: 60_000 });
  await page.evaluate(() => window.sceneAccess.scene.pause());
  return page;
}

function readSize(text) {
  if (!text) return undefined;
  const [, width, height, ratio] =
    /^(\d+)x(\d+)@([\d.]+)$/.exec(text)?.map(Number) ?? [];
  if (!ratio) throw new Error("Write the window as 1024x768@1");
  return { width, height, ratio };
}

async function main([size]) {
  const other = readSize(size);
  const out = await mkdtemp(join(tmpdir(), "rtf-flicker-"));
  let server;
  let browser;
  let highest = 0;
  try {
    await buildSite(out);
    server = await startServer({ root: out, port: 0 });
    browser = await chromium.launch({
      executablePath: process.env.PLAYWRIGHT_CHROMIUM || undefined,
      args: ["--enable-unsafe-swiftshader"],
    });
    const page = await openScene(browser, server.url, other ?? PHONE);
    for (const level of ["medium", "low"]) {
      for (const position of POSITIONS) {
        const share = await page.evaluate(measure, {
          position,
          level,
          step: STEP,
          frames: FRAMES,
          finer: FINER,
          jump: JUMP,
        });
        highest = Math.max(highest, share);
        console.log(`${level}, position ${position}: ${share.toFixed(2)}%`);
      }
    }
  } finally {
    await browser?.close();
    await server?.close();
    await rm(out, { recursive: true, force: true });
  }
  console.log(`Highest: ${highest.toFixed(2)}% of the pixels jump.`);
  if (other) return;
  console.log(
    highest > LIMIT ? `Failed: at most ${LIMIT}%.` : `Limit: ${LIMIT}%.`,
  );
  if (highest > LIMIT) process.exitCode = 1;
}

if (
  process.argv[1] &&
  import.meta.url === pathToFileURL(process.argv[1]).href
) {
  main(process.argv.slice(2)).catch((error) => {
    console.error(error.message);
    process.exitCode = 1;
  });
}
