import assert from "node:assert/strict";
import {
  appendFile,
  cp,
  mkdtemp,
  readFile,
  rename,
  rm,
  writeFile,
} from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { after, before, test } from "node:test";
import { fileURLToPath } from "node:url";
import { buildSite } from "../../tools/build.mjs";
import { check, checkCurrent, collect } from "../../tools/pack.mjs";
import { linkFile, linkFolder } from "./links.js";

const ROOT = fileURLToPath(new URL("../..", import.meta.url));

let temporary;
let project; // a copy of what goes into the ZIP, unchanged
before(async () => {
  temporary = await mkdtemp(join(tmpdir(), "rtf-pack-test-"));
  project = join(temporary, "project");
  await collect(ROOT, project);
});
after(() => rm(temporary, { recursive: true }));

/** A copy of the project to break. */
async function copy() {
  const folder = await mkdtemp(join(temporary, "copy-"));
  await cp(project, folder, { recursive: true });
  return folder;
}
const settingsWith = async (from, to) => {
  const folder = await copy();
  const file = join(folder, "site/settings.js");
  const source = await readFile(file, "utf8");
  assert.ok(source.includes(from));
  await writeFile(file, source.replace(from, to));
  return folder;
};

test("the project's own files may be packed", () => check(project));

test("contact details stop it, however they are typed", async () => {
  for (const [from, to] of [
    ['telefon: ""', 'telefon: "000"'],
    ['telefon: ""', "telefon: 000"],
    ["// WHATSAPP.", "// 000 WHATSAPP."],
    ["sosial: []", 'sosial: ["https://example.com/a"]'],
  ]) {
    await assert.rejects(check(await settingsWith(from, to)), /settings\.js/);
  }
});

test("code in the settings stops it and is never run", async () => {
  // `node:vm` does not hold this: it reaches the process that runs the check.
  const code =
    'window.constructor.constructor("return process")().env.RTF_IT_RAN = "yes";';
  const reaching = await settingsWith("window.RTF_SETTINGS", `${code}\n$&`);
  await assert.rejects(check(reaching), /settings\.js is not the empty file/);
  assert.equal(process.env.RTF_IT_RAN, undefined);

  const endless = await settingsWith("window.RTF_SETTINGS", "for (;;);\n$&");
  await assert.rejects(check(endless), /settings\.js is not the empty file/);
});

test("a file more, less or changed in logo/ stops it", async () => {
  const more = await copy();
  await writeFile(join(more, "logo/private.pdf"), "x");
  await assert.rejects(check(more), /logo\/ is not .*private\.pdf/);
  const less = await copy();
  await rm(join(less, "logo/rtf-icon.svg"));
  await assert.rejects(check(less), /logo\/ is not/);
  const changed = await copy();
  await appendFile(join(changed, "logo/rtf-icon-16.png"), "x");
  await assert.rejects(check(changed), /logo\/ is not/);
});

/** An empty folder to collect into. */
const target = () => mkdtemp(join(temporary, "out-"));

test("links to files are not followed", async (t) => {
  const outside = join(temporary, "outside.txt");
  await writeFile(outside, "x");

  const inside = await copy();
  if (!(await linkFile(t, outside, join(inside, "logo/link.txt")))) return;
  await assert.rejects(collect(inside, await target()), /logo.link\.txt/);

  const file = await copy();
  await rm(join(file, "package.json"));
  if (!(await linkFile(t, outside, join(file, "package.json")))) return;
  await assert.rejects(
    collect(file, await target()),
    /package\.json is a link/,
  );
});

test("links to folders are not followed", async () => {
  const above = await copy();
  await rename(join(above, "tools"), join(temporary, "tools"));
  await linkFolder(join(temporary, "tools"), join(above, "tools"));
  await assert.rejects(collect(above, await target()), /tools.* behind one/);
});

test("missing files, wrong line endings and personal paths stop it", async () => {
  const missing = await copy();
  await rm(join(missing, "site/assets/still/it-tall.avif"));
  await assert.rejects(check(missing), /Missing: .*it-tall\.avif/);

  const endings = await copy();
  await appendFile(join(endings, "LOCALHOST.cmd"), "rem\n");
  await assert.rejects(check(endings), /LOCALHOST\.cmd has no Windows/);

  const path = await copy();
  await appendFile(join(path, "site/assets/app.js"), "// /home/someone/x");
  await assert.rejects(check(path), /path of this computer.*app\.js/);
});

test("a site that differs from a fresh build stops it", async () => {
  const site = await mkdtemp(join(temporary, "site-"));
  await buildSite(site);
  await checkCurrent(site);

  await writeFile(join(site, "assets/old.js"), "x");
  await appendFile(join(site, "assets/app.js"), "x");
  await rm(join(site, "ru.html"));
  await assert.rejects(checkCurrent(site), (error) => {
    for (const file of ["old.js", "app.js", "ru.html"]) {
      assert.ok(error.message.includes(file), file);
    }
    return true;
  });
});
