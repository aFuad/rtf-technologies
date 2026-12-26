import assert from "node:assert/strict";
import { mkdir, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { after, before, test } from "node:test";
import { buildSite, checkTexts, outlinePath } from "../../tools/build.mjs";
import { renderPage } from "../../src/page.js";

let folder;
let html;
before(async () => {
  folder = await mkdtemp(join(tmpdir(), "rtf ə "));
  await buildSite(folder);
  html = await readFile(join(folder, "index.html"), "utf8");
});
after(() => rm(folder, { recursive: true }));

const readText = async (lang) =>
  JSON.parse(
    await readFile(
      new URL(`../../src/text/${lang}.json`, import.meta.url),
      "utf8",
    ),
  );

test("language files with other keys or empty values stop the build", async () => {
  const [az, en, ru] = await Promise.all(["az", "en", "ru"].map(readText));
  checkTexts({ az, en, ru });
  assert.throws(() => checkTexts({ az: { a: "x" }, en: { b: "x" } }), /differ/);
  assert.throws(() => checkTexts({ az: { a: "x" }, en: {} }), /differ/);
  assert.throws(() => checkTexts({ az: { a: " " } }), /Empty text: az.a/);
  assert.throws(
    () => checkTexts({ az: { a: ["x"] }, en: { a: [] } }),
    /differ/,
  );
});

test("the page has the name, the offer and the way to contact", () => {
  assert.match(html, /<html lang="az">/);
  assert.match(html, /<title>RTF Technologies: Sayt, mobil tətbiq, /);
  assert.match(html, /<h1 class="offer">Sayt, mobil tətbiq, süni intellekt/);
  assert.match(html, /<a class="action" href="#contact">Əlaqə<\/a>/);
  assert.doesNotMatch(html, /RFT|tel:|Zəng/);
});

test("the page needs nothing from outside and no inline code", async () => {
  const css = await readFile(join(folder, "assets/site.css"), "utf8");
  assert.doesNotMatch(html, /(src|href)="(https?:)?\/\//);
  assert.doesNotMatch(css, /url\("?(https?:|\/)/);
  assert.doesNotMatch(html, /<script(?![^>]* src=)|<style| style=| on\w+=/);
  assert.match(html, /default-src 'self'; object-src 'none'/);
});

test("text is escaped, and U+2011 becomes a hyphen that does not break", async () => {
  const text = await readText("ru");
  text.opening.offer = 'A <b>"и" ИТ\u2011поддержка & ещё';
  const page = renderPage({ lang: "ru", text, logo: "", outlines: [] });
  assert.match(
    page,
    /<h1 class="offer">A &lt;b&gt;&quot;и&quot; <span class="nowrap">ИТ-поддержка<\/span> &amp; ещё<\/h1>/,
  );
  assert.match(page, /<title>[^<]*ИТ-поддержка &amp; ещё<\/title>/);
  assert.doesNotMatch(page, /\u2011/);
});

test("the outline is seen from the opening's camera", () => {
  const numbers = outlinePath("wide")
    .match(/-?[\d.]+/g)
    .map(Number);
  const xs = numbers.filter((_, index) => index % 2 === 0);
  const ys = numbers.filter((_, index) => index % 2 === 1);
  // The mark is inside the window, before the shift to the side.
  assert.ok(Math.max(...ys.map(Math.abs)) < 500);
  assert.ok(Math.max(...xs) > 300 && Math.min(...xs) < -300);
});

test("a new build keeps settings.js", async () => {
  const settings = join(folder, "settings.js");
  await writeFile(settings, "mine");
  await buildSite(folder);
  assert.equal(await readFile(settings, "utf8"), "mine");
});

test("a build changes nothing in a folder that is not its own", async () => {
  const other = join(folder, "other");
  const page = join(other, "index.html");
  const picture = join(other, "assets/picture.png");
  await mkdir(join(other, "assets"), { recursive: true });
  await writeFile(picture, "theirs");
  await assert.rejects(buildSite(other), /assets is not from this build/);

  // A page that only quotes the mark of our pages is foreign too.
  const comment = html.match(/<!--.*?-->/)[0];
  for (const content of [
    "theirs",
    `<!doctype html><p>${comment}</p>`,
    `<!doctype html><p>Text</p>${comment}`,
  ]) {
    await writeFile(page, content);
    await assert.rejects(buildSite(other), /index.html is not from this build/);
    assert.equal(await readFile(page, "utf8"), content);
    assert.equal(await readFile(picture, "utf8"), "theirs");
  }

  await rm(join(other, "assets"), { recursive: true });
  await assert.rejects(buildSite(other), /index.html is not from this build/);
});

test("the root keeps the browser's own font size", async () => {
  // Every rem rests on it (design-system.md).
  const css = await readFile(join(folder, "assets/site.css"), "utf8");
  const roots = [...css.matchAll(/(?:^|[}{])(?:html|:root)\{([^}]*)\}/g)];
  assert.ok(roots.length >= 2);
  for (const [, rules] of roots) {
    assert.doesNotMatch(rules, /(?:^|;)font(?:-size)?:/);
  }
});
