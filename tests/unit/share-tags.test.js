import assert from "node:assert/strict";
import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { after, before, test } from "node:test";
import { buildSite } from "../../tools/build.mjs";
import {
  SHARE_PICTURE,
  siteAddress,
  withShareTags,
  writeShareTags,
} from "../../tools/share-tags.mjs";

const PAGES = ["index.html", "en.html", "ru.html"];
let folder;
let plain;
const pages = () =>
  Promise.all(PAGES.map((name) => readFile(join(folder, name), "utf8")));
const setAddress = (address) =>
  writeFile(
    join(folder, "settings.js"),
    `\ufeffwindow.RTF_SETTINGS = {\n  sayt_unvani: "${address}",\n};\n`,
  );
const tag = (html, name) =>
  html.match(new RegExp(`<meta property="og:${name}" content="([^"]*)">`))?.[1];

before(async () => {
  folder = await mkdtemp(join(tmpdir(), "rtf-tags-"));
  await buildSite(folder);
  plain = await pages();
});
after(() => rm(folder, { recursive: true }));

test("US-07/AC-1: each page gets its own tags, once", async () => {
  await writeFile(join(folder, SHARE_PICTURE), "");
  await setAddress("https://example.com");
  await writeShareTags(folder);
  const written = await pages();
  const descriptions = new Set();
  written.forEach((html, index) => {
    const file = index === 0 ? "" : PAGES[index];
    assert.equal(tag(html, "url"), `https://example.com/${file}`);
    assert.equal(tag(html, "image"), `https://example.com/${SHARE_PICTURE}`);
    assert.match(tag(html, "title"), /RTF Technologies/);
    assert.equal(tag(html, "title"), html.match(/<title>(.*)<\/title>/)[1]);
    descriptions.add(tag(html, "description"));
    assert.equal(html.replace(/ *<meta property="og:.*\n/g, ""), plain[index]);
  });
  assert.equal(descriptions.size, 3);

  await writeShareTags(folder);
  assert.deepEqual(await pages(), written);
});

test("another address replaces the first, none removes the tags", async () => {
  await setAddress("https://example.org/rtf/");
  await writeShareTags(folder);
  for (const html of await pages()) {
    assert.match(tag(html, "url"), /^https:\/\/example\.org\/rtf\//);
    assert.doesNotMatch(html, /example\.com/);
  }
  for (const address of ["", "example.org", "javascript:alert(1)"]) {
    await setAddress(address);
    await writeShareTags(folder);
    assert.deepEqual(await pages(), plain, address);
  }
});

test("without the picture there is no address of one", async () => {
  await rm(join(folder, SHARE_PICTURE), { force: true });
  await setAddress("https://example.com");
  await writeShareTags(folder);
  for (const html of await pages()) assert.equal(tag(html, "image"), undefined);
});

test("a folder with any other page is left alone (SEC-1)", async () => {
  const foreign =
    '<!doctype html>\n<title>A</title>\n<meta property="og:title" content="A">\n';
  const other = await mkdtemp(join(tmpdir(), "rtf-other-"));
  await writeFile(join(other, "index.html"), plain[0]);
  await writeFile(join(other, "ru.html"), foreign);
  await writeFile(
    join(other, "settings.js"),
    'window.RTF_SETTINGS = { sayt_unvani: "https://example.com" };',
  );
  await assert.rejects(writeShareTags(other), /bizim saytın deyil.*ru\.html/);
  assert.equal(await readFile(join(other, "index.html"), "utf8"), plain[0]);
  assert.equal(await readFile(join(other, "ru.html"), "utf8"), foreign);
  await rm(other, { recursive: true });
});

test("nothing in an address can leave its attribute", () => {
  const html = withShareTags(plain[0], {
    site: 'https://example.com/"><b>&/',
    file: "index.html",
    locale: "az_AZ",
    picture: false,
  });
  assert.equal(tag(html, "url"), "https://example.com/&quot;><b>&amp;/");
});

test("the settings file is read, never run", () => {
  const address = "https://example.com/";
  const entry = (line) => siteAddress(`window.RTF_SETTINGS = {\n${line}\n};`);
  assert.equal(entry(`  sayt_unvani: "https://example.com",`), address);
  assert.equal(entry(`  "sayt_unvani" : 'https://example.com'`), address);
  assert.equal(
    entry(`  // sayt_unvani: "https://example.org",\n  sayt_unvani: "",`),
    undefined,
  );
  assert.equal(
    entry(`  email: "a//b", sayt_unvani: "https://example.com",`),
    address,
  );
  assert.equal(entry(`  sayt_unvani: process.exit(7),`), undefined);
  assert.equal(siteAddress(""), undefined);
});

test("without a settings file the pages stay as they are", async () => {
  await rm(join(folder, "settings.js"));
  await writeShareTags(folder);
  assert.deepEqual(await pages(), plain);
  await writeShareTags(join(folder, "missing"));
});
