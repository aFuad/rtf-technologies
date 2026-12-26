/**
 * Takes the still pictures from the 3D, so that they match it exactly
 * (`architecture.md`, "Still pictures"). Which there are, and where they lie on
 * the page, is decided in `src/app/still.js`.
 *
 *   npm run still -- --out <folder>              all of them
 *   npm run still -- --out <folder> opening web  only these stops
 *
 * Only the assembly task (F5) puts them into `src/images/still/`.
 */
import { mkdir, mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { chromium } from "@playwright/test";
import sharp from "sharp";
import { allPictures, SHAPES, STOP_NAMES } from "../src/app/still.js";
import { framedAs } from "../src/stops.js";
import { buildSite } from "./build.mjs";
import { startServer } from "./serve.mjs";

/** AVIF quality. The network's many fine lines go over the size limit at 45. */
const qualityOf = (position) => (STOP_NAMES[position] === "it" ? 42 : 45);

/**
 * The window in which the canvas shows exactly the picture. For nearly square
 * ones the window is narrower than the canvas: from its width comes the lens.
 * @param {{ set: import("../src/stops.js").CameraSet, shape: keyof typeof SHAPES }} picture
 */
export function viewOf({ set, shape }) {
  const { width, frame, lens } = SHAPES[shape];
  return {
    width: lens ? (framedAs(set) * frame) / lens : width,
    height: frame,
    top: 0,
    kind: shape === "tall" ? "phone" : "desktop",
    nearlySquare: shape === "square",
    cameraSet: set,
  };
}

/** Runs in the page: a fresh scene in a canvas of the picture's size. */
async function drawIn({ width, height, view, position, enlarge }) {
  document.body.replaceChildren();
  const canvas = document.createElement("canvas");
  canvas.style.cssText = `position:absolute;inset:0 auto auto 0;width:${width}px;height:${height}px`;
  document.body.append(canvas);
  const scene = await new Promise((done, fail) => {
    const started = window.RTFScene.start(canvas, {
      level: "high",
      force: true,
      getScroll: () => ({ progress: 0, windows: 0 }),
      getView: () => view,
      onReady: () => done(started),
      onCamera() {},
      onLevel() {},
      onStill: fail,
    });
  });
  scene.pause();
  scene.inspect.draw({ position, time: 0, level: "high", enlarge });
  // Before the browser empties the canvas again.
  const picture = canvas.toDataURL("image/png");
  scene.dispose();
  return picture;
}

/**
 * Builds the present code and opens it in a browser. `draw` returns a PNG of
 * the city at rest, `width` x `height`, or `enlarge` times that.
 */
export async function openScene() {
  const site = await mkdtemp(join(tmpdir(), "rtf-still-"));
  let server;
  let browser;
  const close = async () => {
    await browser?.close();
    await server?.close();
    await rm(site, { recursive: true, force: true });
  };
  try {
    // Without the old pictures: they may be incomplete or too large.
    await buildSite(site, { pictures: false });
    server = await startServer({ root: site, port: 0 });
    browser = await chromium.launch({
      executablePath: process.env.PLAYWRIGHT_CHROMIUM || undefined,
      args: ["--enable-unsafe-swiftshader"],
    });
    const page = await browser.newPage();
    // The page itself stays still and out of the way; the atlas needs its font.
    await page.emulateMedia({ reducedMotion: "reduce" });
    await page.goto(server.url);
    await page.addScriptTag({ url: "assets/scene.js" });
    await page.evaluate(() => document.fonts.ready);
    return {
      close,
      async draw({ width, height, view, position, enlarge = 1 }) {
        await page.setViewportSize({ width, height });
        const drawn = await page.evaluate(drawIn, {
          width,
          height,
          view,
          position,
          enlarge,
        });
        return Buffer.from(drawn.split(",")[1], "base64");
      },
    };
  } catch (error) {
    await close();
    throw error;
  }
}

/** @param {string[]} args */
export function readArguments(args) {
  const index = args.indexOf("--out");
  const folder = index === -1 ? undefined : args[index + 1];
  if (!folder || folder.startsWith("--")) {
    throw new Error("--out needs a folder");
  }
  const stops = args.toSpliced(index, 2);
  const unknown = stops.filter((name) => !STOP_NAMES.includes(name));
  if (unknown.length) {
    throw new Error(
      `Unknown: ${unknown.join(", ")}. Stops: ${STOP_NAMES.join(", ")}`,
    );
  }
  return {
    out: resolve(folder),
    pictures: allPictures().filter(
      ({ position }) => !stops.length || stops.includes(STOP_NAMES[position]),
    ),
  };
}

async function main(args) {
  const { out, pictures } = readArguments(args);
  const scene = await openScene();
  try {
    await mkdir(out, { recursive: true });
    for (const picture of pictures) {
      const { width, height } = SHAPES[picture.shape];
      const { position } = picture;
      const view = viewOf(picture);
      const drawn = await scene.draw({ width, height, view, position });
      const file = await sharp(drawn)
        .removeAlpha()
        .avif({ quality: qualityOf(position) })
        .toBuffer();
      await writeFile(join(out, picture.file), file);
      console.log(`${picture.file}: ${(file.length / 1000).toFixed(1)} KB`);
    }
  } finally {
    await scene.close();
  }
}

if (
  process.argv[1] &&
  import.meta.url === pathToFileURL(process.argv[1]).href
) {
  main(process.argv.slice(2)).catch((error) => {
    console.error(error.message ?? error);
    process.exitCode = 1;
  });
}
