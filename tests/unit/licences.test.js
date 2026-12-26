import assert from "node:assert/strict";
import { mkdtemp, readFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { buildSite } from "../../tools/build.mjs";

test("the site carries the licences of others' work in full", async (t) => {
  const folder = await mkdtemp(join(tmpdir(), "rtf-licences-"));
  t.after(() => rm(folder, { recursive: true }));
  await buildSite(folder);
  const licences = await readFile(join(folder, "assets/licences.txt"), "utf8");
  for (const source of [
    "../../node_modules/three/LICENSE",
    "../../src/fonts/OFL.txt",
  ]) {
    const text = await readFile(new URL(source, import.meta.url), "utf8");
    assert.ok(text.trim(), source);
    assert.ok(licences.includes(text.trim()), source);
  }
});
