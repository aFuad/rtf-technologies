/**
 * Builds the site: plain files that open by double-click, at localhost and on
 * any host.
 *
 *   node tools/build.mjs                 writes site/ (assembly tasks only)
 *   node tools/build.mjs --out <folder>  writes somewhere else
 *   node tools/build.mjs --watch         rebuilds a temporary folder and serves it
 */
import { constants, existsSync, watch } from "node:fs";
import {
  copyFile,
  mkdir,
  mkdtemp,
  readdir,
  readFile,
  rm,
  stat,
  writeFile,
} from "node:fs/promises";
import { spawn } from "node:child_process";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { gzipSync } from "node:zlib";
import * as esbuild from "esbuild";
import { allPictures, pictureFile, STOP_NAMES } from "../src/app/still.js";
import { markOutline } from "../src/logo/mark.js";
import { LANGUAGES, renderPage } from "../src/page.js";
import {
  cameraAt,
  CAMERA_SET_NAMES,
  FLIGHT_LENGTHS,
  framedAs,
} from "../src/stops.js";
import { calculatePace } from "./pace.mjs";

const ROOT = fileURLToPath(new URL("..", import.meta.url));
const SRC = join(ROOT, "src");

/** The one file of the site that people edit. Builds never change it. */
const SETTINGS = "settings.js";

/** The start of a page that this script has written (`page.js`). */
const GENERATED = /^<!doctype html>\s*<!-- Bu fayl avtomatik yaradılır\./;

/** Written by `still.mjs`. Without this folder the site has no still pictures. */
const STILLS = join(SRC, "images/still");

/** For link previews. The name is also in `share-tags.mjs`. */
const SHARE_PICTURE = "share-picture.jpg";

/**
 * Work of others that the site contains. Their licences ask that the whole
 * text goes with every copy.
 */
const LICENCES = [
  {
    work: "three.js, in scene.js",
    file: join(ROOT, "node_modules/three/LICENSE"),
  },
  {
    work: "Geologica, in fonts/geologica.woff2",
    file: join(SRC, "fonts/OFL.txt"),
  },
];

/** Limits in KB (NFR-02): text files after gzip, all others as they are. */
const FIRST_SCREEN_LIMIT = 100;
const OPENING_PICTURE_LIMIT = 60;
const PICTURE_LIMIT = 90;
const PICTURES_LIMIT = 400;
const SCENE_LIMIT = 180;
const TOTAL_LIMIT = 1000;

/** Parts of the bowl. With fewer its corners show on large screens. */
const OUTLINE_STEPS = 32;

const STYLES = ["base", "opening", "services", "contact", "notice"];
const SCRIPT_OPTIONS = {
  bundle: true,
  minify: true,
  format: "iife",
  charset: "utf8",
  legalComments: "eof",
  target: ["chrome120", "firefox120", "safari17"],
};

/**
 * Stops the build if a language file has other keys than the first one, or an
 * empty value. Only `reviewNote` differs: every language has it but the first,
 * which is the Founder's own.
 * @param {Record<string, any>} texts by language
 */
export function checkTexts(texts) {
  const keysOf = (value, path) => {
    if (typeof value === "string") {
      if (!value.trim()) throw new Error(`Empty text: ${path}`);
      return [path];
    }
    return Object.entries(value).flatMap(([key, inner]) =>
      keysOf(inner, `${path}.${key}`),
    );
  };
  const [first, ...others] = Object.keys(texts);
  const listOf = (lang) =>
    keysOf(texts[lang], lang).map((key) => key.slice(lang.length + 1));
  const expected = new Set([...listOf(first), "reviewNote"]);
  for (const lang of others) {
    const keys = new Set(listOf(lang));
    const different = [
      ...[...expected].filter((key) => !keys.has(key)),
      ...[...keys].filter((key) => !expected.has(key)),
    ];
    if (different.length) {
      throw new Error(`${lang}.json and ${first}.json differ: ${different}`);
    }
  }
}

/**
 * The mark as the opening's camera sees it, before `shift`, with the height of
 * the city's space as 1000 and its centre at 0.
 * @param {import("../src/stops.js").CameraSet} name
 */
export function outlinePath(name) {
  // So wide that the lens is not widened: the CSS scales the outline instead.
  const view = { width: 1e6, height: 1, cameraSet: name };
  const { at, look, fov } = cameraAt(0, view);
  const minus = (a, b) => a.map((value, index) => value - b[index]);
  const dot = (a, b) => a.reduce((sum, value, i) => sum + value * b[i], 0);
  const unit = (a) => a.map((value) => value / Math.hypot(...a));

  const forward = unit(minus(look, at));
  const right = unit([forward[1], -forward[0], 0]);
  const up = [
    right[1] * forward[2],
    -right[0] * forward[2],
    right[0] * forward[1] - right[1] * forward[0],
  ];
  const scale = 500 / Math.tan((fov * Math.PI) / 360);
  const points = markOutline(OUTLINE_STEPS).map(([x, y]) => {
    const ray = minus([x, y, 0], at);
    const depth = dot(ray, forward);
    return [dot(ray, right), -dot(ray, up)].map(
      (value) => +((value / depth) * scale).toFixed(1),
    );
  });
  return `M${points.map((point) => point.join(" ")).join("L")}Z`;
}

/** What the CSS needs from `stops.js`: lengths of flights and the outlines. */
function calculatedStyles() {
  const outlines = [...new Set(CAMERA_SET_NAMES.map(outlinePath))];
  const tall = outlines.indexOf(outlinePath("tall"));
  const variables = (name) => {
    const [x, y] = cameraAt(0, { width: 1, height: 1, cameraSet: name }).shift;
    return `--shift-x:${x};--shift-y:${y};--framed-as:${framedAs(name) ?? 1}`;
  };
  const css = [
    // Only a long page has flights.
    ...FLIGHT_LENGTHS.map(
      (length, index) =>
        `html[data-length="long"] .flight-${index}{height:${length * 100}svh}`,
    ),
    // Without scripts: the phone layout at every width.
    `.outline{${variables("tall")}}`,
    `html:not([data-camera-set]) .outline-${tall}{display:block}`,
    ...CAMERA_SET_NAMES.flatMap((name) => {
      const here = `html[data-camera-set="${name}"]`;
      const index = outlines.indexOf(outlinePath(name));
      return [
        `${here} .outline{${variables(name)}}`,
        `${here} .outline .outline-${index}{display:block}`,
      ];
    }),
  ].join("\n");
  return { css, outlines };
}

async function buildStyles(assets, calculated) {
  await esbuild.build({
    stdin: {
      contents:
        STYLES.map((name) => `@import "./${name}.css";`).join("\n") +
        `\n@import "calculated.css";`,
      loader: "css",
      resolveDir: join(SRC, "styles"),
    },
    bundle: true,
    minify: true,
    target: SCRIPT_OPTIONS.target,
    external: ["*.woff2"],
    outfile: join(assets, "site.css"),
    logLevel: "warning",
    plugins: [
      {
        name: "calculated",
        setup(build) {
          build.onResolve({ filter: /^calculated\.css$/ }, ({ path }) => ({
            path,
            namespace: "calculated",
          }));
          build.onLoad({ filter: /.*/, namespace: "calculated" }, () => ({
            contents: calculated,
            loader: "css",
          }));
        },
      },
    ],
  });
}

async function buildScripts(assets) {
  await esbuild.build({
    ...SCRIPT_OPTIONS,
    entryPoints: {
      start: join(SRC, "app/start.js"),
      app: join(SRC, "app/main.js"),
      scene: join(SRC, "scene/index.js"),
    },
    define: { PACE_TABLES: JSON.stringify(calculatePace()) },
    outdir: assets,
    logLevel: "warning",
  });
}

async function readTexts() {
  const texts = {};
  for (const file of (await readdir(join(SRC, "text"))).sort()) {
    const content = await readFile(join(SRC, "text", file), "utf8");
    texts[file.replace(".json", "")] = JSON.parse(content);
  }
  checkTexts(texts);
  return texts;
}

/** Whether a page was written by this script. */
async function isGenerated(page) {
  const start = (await readFile(page, "utf8")).slice(0, 200);
  return GENERATED.test(start);
}

/**
 * Removes the last build: everything in its `assets/`, also files added there
 * by hand. Stops before it changes anything if a page or `assets/` is not from
 * this script.
 */
async function clean(out) {
  const pages = LANGUAGES.map(({ file }) => join(out, file)).filter(existsSync);
  for (const page of pages) {
    if (!(await isGenerated(page))) {
      throw new Error(`${page} is not from this build. Nothing was changed.`);
    }
  }
  const assets = join(out, "assets");
  if (!pages.length && existsSync(assets)) {
    throw new Error(`${assets} is not from this build. Nothing was changed.`);
  }
  await rm(assets, { recursive: true, force: true });
}

async function sizeOf(file) {
  return /\.(html|css|js|svg)$/.test(file)
    ? gzipSync(await readFile(file)).length
    : (await stat(file)).size;
}

/** Fails above the limits of NFR-02. */
async function checkSizes(out) {
  const kb = async (...files) => {
    const sizes = await Promise.all(
      files.map((file) => sizeOf(join(out, file))),
    );
    return sizes.reduce((sum, size) => sum + size, 0) / 1000;
  };
  const assets = (await readdir(join(out, "assets"), { recursive: true }))
    .map((file) => join("assets", file))
    .filter((file) => /\.\w+$/.test(file));
  // Visitors load neither the licences nor the share picture.
  const code = assets.filter((file) => /\.(css|js|svg|ico|woff2)$/.test(file));
  const shared = code.filter((file) => !file.endsWith("scene.js"));
  const rows = [["Scene", await kb("assets/scene.js"), SCENE_LIMIT]];

  let pictures = 0;
  if (existsSync(join(out, "assets/still"))) {
    for (const { file, position } of allPictures()) {
      const limit = position === 0 ? OPENING_PICTURE_LIMIT : PICTURE_LIMIT;
      rows.push([file, await kb(`assets/still/${file}`), limit]);
    }
    // One visitor loads the pictures of one camera set.
    const sums = await Promise.all(
      CAMERA_SET_NAMES.map((set) =>
        kb(
          ...STOP_NAMES.map(
            (_, position) => `assets/still/${pictureFile(position, set)}`,
          ),
        ),
      ),
    );
    pictures = Math.max(...sums);
    rows.push(["Pictures of one visit", pictures, PICTURES_LIMIT]);
  }
  for (const { file: page } of LANGUAGES) {
    rows.push([
      `First screen, ${page}`,
      await kb(page, ...shared),
      FIRST_SCREEN_LIMIT,
    ]);
    rows.push([
      `Everything, ${page}`,
      (await kb(page, ...code)) + pictures,
      TOTAL_LIMIT,
    ]);
  }
  for (const [name, size, limit] of rows) {
    console.log(`${name}: ${size.toFixed(1)} KB of ${limit}`);
  }
  const over = rows.filter(([, size, limit]) => size > limit);
  if (over.length) {
    throw new Error(`Too large: ${over.map(([name]) => name).join("; ")}`);
  }
}

/**
 * Puts the settings file beside the pages. One that is there already stays as
 * it is, so `site/` always keeps its own.
 */
async function addSettings(out) {
  try {
    await copyFile(
      join(ROOT, "site", SETTINGS),
      join(out, SETTINGS),
      constants.COPYFILE_EXCL,
    );
  } catch (error) {
    if (error.code !== "EEXIST") throw error;
  }
}

/** Copies the pictures there are. Of the still pictures it takes all or fails. */
async function addPictures(assets) {
  if (existsSync(STILLS)) {
    await mkdir(join(assets, "still"));
    await Promise.all(
      allPictures().map(({ file }) =>
        copyFile(join(STILLS, file), join(assets, "still", file)),
      ),
    );
  }
  const share = join(SRC, "images", SHARE_PICTURE);
  if (existsSync(share)) await copyFile(share, join(assets, SHARE_PICTURE));
}

async function addLicences(assets) {
  const texts = await Promise.all(
    LICENCES.map(async ({ work, file }) => {
      const text = (await readFile(file, "utf8")).trim();
      if (!text) throw new Error(`Empty licence: ${file}`);
      return `${work}\n${"=".repeat(work.length)}\n\n${text}\n`;
    }),
  );
  await writeFile(join(assets, "licences.txt"), texts.join("\n\n"));
}

/**
 * @param {string} out the folder that gets the site
 * @param {{ pictures?: boolean }} [options] `pictures`: false leaves out the
 *   still pictures and the share picture
 */
export async function buildSite(out, { pictures = true } = {}) {
  const assets = join(out, "assets");
  const texts = await readTexts();
  const logo = await readFile(join(SRC, "images/rtf-logo-white.svg"), "utf8");
  const { css, outlines } = calculatedStyles();

  await clean(out);
  await mkdir(out, { recursive: true });
  // The pages first: they show the next build that assets/ is ours, even if
  // this one breaks off.
  for (const { lang, file } of LANGUAGES) {
    const page = renderPage({ lang, text: texts[lang], logo, outlines });
    await writeFile(join(out, file), page);
  }
  await addSettings(out);
  await mkdir(join(assets, "fonts"), { recursive: true });
  await Promise.all([
    buildStyles(assets, css),
    buildScripts(assets),
    copyFile(
      join(SRC, "fonts/geologica.woff2"),
      join(assets, "fonts/geologica.woff2"),
    ),
    ...["rtf-icon.svg", "favicon.ico"].map((file) =>
      copyFile(join(SRC, "images", file), join(assets, file)),
    ),
    pictures && addPictures(assets),
    addLicences(assets),
  ]);
  await checkSizes(out);
}

async function develop() {
  const { startServer } = await import("./serve.mjs");
  const out = await mkdtemp(join(tmpdir(), "rtf-site-"));
  await buildSite(out);
  const { url } = await startServer({ root: out });
  console.log(`${url} (3D without the usual checks: ${url}?view=3d)`);

  let timer;
  let last = Promise.resolve();
  watch(SRC, { recursive: true }, () => {
    clearTimeout(timer);
    timer = setTimeout(() => {
      // A new process, because this one keeps the modules that it has loaded.
      last = last.then(() => {
        return new Promise((done) => {
          spawn(process.execPath, [import.meta.filename, "--out", out], {
            stdio: "inherit",
          }).on("close", done);
        });
      });
    }, 100);
  });
}

async function main(args) {
  if (args.includes("--watch")) return develop();
  const index = args.indexOf("--out");
  if (index !== -1 && !args[index + 1]) {
    throw new Error("--out needs a folder");
  }
  const out = index === -1 ? join(ROOT, "site") : resolve(args[index + 1]);
  await buildSite(out);
  console.log(`Built ${out}`);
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
