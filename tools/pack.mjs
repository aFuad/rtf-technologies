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
import { createHash } from "node:crypto";
import { cp, mkdtemp, readdir, readFile, realpath, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { extname, join, normalize, relative, resolve } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { promisify } from "node:util";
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

/**
 * SHA-256 of the empty `settings.js`. The file is only compared, never run: code
 * in it could do everything on this computer. A fresh build is no measure for
 * it, because the build copies the file from `site/`. After a change of its
 * explanations, make sure that every entry is empty before changing this.
 */
const EMPTY_SETTINGS =
  "f6c9794fa0de12221ca5eb54770625b0f747d5cfb39f56b64cc309fe8a8ab168";
/**
 * The same for `logo/`, the Founder's folder, over its sorted lines of
 * "<SHA-256 of the file> <name>".
 */
const FOUNDERS_LOGO =
  "c58571c84360c38ea85b9245560ed4206260a9c7a79298057dbce3db52cbe93c";

const sha256 = (data) => createHash("sha256").update(data).digest("hex");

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

/** Copies what belongs in the ZIP. Links would bring in files from elsewhere. */
export async function collect(root, folder) {
  const base = await realpath(root);
  for (const path of CONTENTS) {
    const source = join(base, path);
    if ((await realpath(source)) !== source) {
      throw new Error(`${path} is a link or lies behind one`);
    }
    await cp(source, join(folder, path), { recursive: true });
  }
  const entries = await readdir(folder, {
    recursive: true,
    withFileTypes: true,
  });
  const others = entries.filter((one) => !one.isFile() && !one.isDirectory());
  if (others.length) {
    const names = others.map(({ parentPath, name }) =>
      relative(folder, join(parentPath, name)),
    );
    throw new Error(`Neither a file nor a folder: ${names.join(", ")}`);
  }
}

/** Stops if `site` is not what the present code builds. */
export async function checkCurrent(site) {
  const fresh = await mkdtemp(join(tmpdir(), "rtf-fresh-"));
  try {
    await buildSite(fresh);
    const old = [];
    for (const file of new Set([
      ...(await filesIn(fresh)),
      ...(await filesIn(site)),
    ])) {
      // `check()` compares this one.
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
export async function check(folder) {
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
  const settings = await readFile(join(folder, "site/settings.js"));
  if (sha256(settings) !== EMPTY_SETTINGS) {
    throw new Error(
      "site/settings.js is not the empty file: look for contact details or code in it",
    );
  }
  const logos = (await filesIn(join(folder, "logo"))).sort();
  const lines = await Promise.all(
    logos.map(
      async (file) =>
        `${sha256(await readFile(join(folder, "logo", file)))} ${file}\n`,
    ),
  );
  if (sha256(lines.join("")) !== FOUNDERS_LOGO) {
    throw new Error(
      `logo/ is not the Founder's folder any more. It has: ${logos.join(", ")}`,
    );
  }
}

async function main(args) {
  const index = args.indexOf("--out");
  if (index === -1 || !args[index + 1]) throw new Error("--out needs a file");
  const out = resolve(args[index + 1]);
  const folder = await mkdtemp(join(tmpdir(), "rtf-pack-"));
  try {
    await collect(ROOT, folder);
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
