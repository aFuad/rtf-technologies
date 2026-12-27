/**
 * Packs the built site for the Founder's Windows computer. Without a top folder
 * in the ZIP, because "Extract All" makes one itself (I-51).
 *
 *   node tools/pack.mjs --out <file.zip>
 *
 * Needs the `zip` command. Packs `site/` as it is, and only if the present
 * code builds the same: run `npm run build` first.
 */
import { execFile } from "node:child_process";
import { cp, mkdtemp, readdir, readFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { extname, join, normalize, relative, resolve } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { promisify } from "node:util";
import { runInNewContext } from "node:vm";
import { allPictures } from "../src/app/still.js";
import { buildSite } from "./build.mjs";

const ROOT = fileURLToPath(new URL("..", import.meta.url));

/** Notepad and cmd.exe need Windows line endings in these. */
const WINDOWS_FILES = [
  "LOCALHOST.cmd",
  "TELEFONDA-BAX.cmd",
  "PARAMETRLERI-DEYIS.cmd",
  "OXU-MENI.txt",
];
/** `serve.mjs` needs the other three tools files; early Node.js 22 package.json. */
const CONTENTS = [
  ...WINDOWS_FILES,
  "SAYTI-AC.html",
  "package.json",
  "logo",
  "site",
  "src/app/settings.js",
  "tools/serve.mjs",
  "tools/share-tags.mjs",
  "tools/status-line.js",
];
const NEEDED = [
  "site/index.html",
  "site/en.html",
  "site/ru.html",
  "site/assets/licences.txt",
  "site/assets/share-picture.jpg",
  ...allPictures().map(({ file }) => `site/assets/still/${file}`),
];
const TEXT = [".cmd", ".css", ".html", ".js", ".json", ".mjs", ".svg", ".txt"];
const PERSONAL_PATH = /\/home\/|\/root\/|\/tmp\/|[A-Z]:\\Users/;

const isFilled = (value) =>
  value && typeof value === "object"
    ? Object.values(value).some(isFilled)
    : typeof value === "string" && value.trim() !== "";

/** Paths of all files in a folder, relative to it. */
async function filesIn(folder) {
  const entries = await readdir(folder, {
    recursive: true,
    withFileTypes: true,
  });
  return entries
    .filter((entry) => entry.isFile())
    .map((entry) => relative(folder, join(entry.parentPath, entry.name)));
}

/** Stops if `site` is not what the present code builds. */
async function checkCurrent(site) {
  const fresh = await mkdtemp(join(tmpdir(), "rtf-fresh-"));
  try {
    await buildSite(fresh);
    const old = [];
    for (const file of new Set([
      ...(await filesIn(fresh)),
      ...(await filesIn(site)),
    ])) {
      // The settings belong to the people who edit them.
      if (file === "settings.js") continue;
      const [built, packed] = await Promise.all(
        [fresh, site].map((folder) =>
          readFile(join(folder, file)).catch((error) => {
            if (error.code !== "ENOENT") throw error;
          }),
        ),
      );
      if (!built || !packed || !built.equals(packed)) old.push(file);
    }
    if (old.length) {
      throw new Error(
        `site/ is not what src/ builds now. Run "npm run build" first. Different: ${old.join(", ")}`,
      );
    }
  } finally {
    await rm(fresh, { recursive: true, force: true });
  }
}

/** Stops if something is missing or must not leave this computer. */
async function check(folder) {
  const files = await filesIn(folder);
  const missing = NEEDED.filter((file) => !files.includes(normalize(file)));
  if (missing.length) throw new Error(`Missing: ${missing.join(", ")}`);

  for (const file of WINDOWS_FILES) {
    if (/(?<!\r)\n/.test(await readFile(join(folder, file), "utf8"))) {
      throw new Error(`${file} has no Windows line endings`);
    }
  }
  for (const file of files.filter((name) => TEXT.includes(extname(name)))) {
    if (PERSONAL_PATH.test(await readFile(join(folder, file), "utf8"))) {
      throw new Error(`A path of this computer is in ${file}`);
    }
  }
  const window = {};
  const settings = await readFile(join(folder, "site/settings.js"), "utf8");
  runInNewContext(settings, { window });
  // `yoxlama` is the file's own mark, not something typed in.
  if (isFilled({ ...window.RTF_SETTINGS, yoxlama: "" })) {
    throw new Error("site/settings.js has contact details");
  }
}

async function main(args) {
  const index = args.indexOf("--out");
  if (index === -1 || !args[index + 1]) throw new Error("--out needs a file");
  const out = resolve(args[index + 1]);
  const folder = await mkdtemp(join(tmpdir(), "rtf-pack-"));
  try {
    for (const path of CONTENTS) {
      await cp(join(ROOT, path), join(folder, path), { recursive: true });
    }
    await check(folder);
    await checkCurrent(join(folder, "site"));
    // Otherwise `zip` would add to an older one.
    await rm(out, { force: true });
    await promisify(execFile)("zip", ["-qX9r", out, "."], { cwd: folder });
    console.log(`Packed ${out}`);
  } finally {
    await rm(folder, { recursive: true, force: true });
  }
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
