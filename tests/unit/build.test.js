import assert from "node:assert/strict";
import { mkdir, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { after, before, test } from "node:test";
import { runInNewContext } from "node:vm";
import { buildSite, checkTexts, outlinePath } from "../../tools/build.mjs";
import { LANGUAGES, renderPage } from "../../src/page.js";
import { emptySettings, readRealSettings } from "./empty-settings.js";

let folder;
let html;
const pages = {};
before(async () => {
  folder = await mkdtemp(join(tmpdir(), "rtf ə "));
  await buildSite(folder);
  for (const { lang, file } of LANGUAGES) {
    pages[lang] = await readFile(join(folder, file), "utf8");
  }
  html = pages.az;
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
  // Only the first language has no review note.
  const reviewNote = "x";
  checkTexts({ az: { a: "x" }, en: { a: "x", reviewNote } });
  assert.throws(() => checkTexts({ az: { a: "x" }, en: { a: "x" } }), /differ/);
  assert.throws(
    () => checkTexts({ az: { a: "x", reviewNote }, en: { a: "x" } }),
    /differ/,
  );
});

test("three pages, each complete in its own language", () => {
  const titles = {
    az: "RTF Technologies: Sayt, mobil tətbiq, süni intellekt, dizayn və İT dəstək bir şirkətdən",
    en: "RTF Technologies: Websites, apps, AI, design and IT support from one company",
    ru: "RTF Technologies: Сайты, приложения, ИИ, дизайн и\u00a0ИТ-поддержка в\u00a0одной компании",
  };
  const shape = (page) => [
    ...page.matchAll(/ id="[^"]+"| data-position="\d"|class="flight[^"]*"/g),
  ];
  for (const [lang, page] of Object.entries(pages)) {
    assert.match(page, new RegExp(`<html lang="${lang}"[ >]`));
    assert.ok(page.includes(`<title>${titles[lang]}</title>`));
    assert.doesNotMatch(page, /RFT|undefined/);
    assert.deepEqual(shape(page).map(String), shape(html).map(String));
  }
});

test("no page has text left in another language", () => {
  const visible = (page) =>
    page
      .replace(/<!--.*?-->/gs, "")
      .replace(/<nav.*?<\/nav>/s, "")
      .replace(/<[^>]*>/g, " ");
  assert.doesNotMatch(visible(pages.az), /[а-яё]/i);
  assert.doesNotMatch(visible(pages.en), /[а-яёəğışçöü]/i);
  assert.doesNotMatch(visible(pages.ru), /[əğışçöü]/i);
  const latin = visible(pages.ru).match(/[a-z]+/gi);
  assert.deepEqual(
    new Set(latin),
    new Set("RTF Technologies WhatsApp Road To Future T R".split(" ")),
  );
});

test("the visit in order: four services, start, idea in the climb, contact", () => {
  const order = [
    ...html.matchAll(/<section [^>]*id="(\w+)"|class="flight (flight-\d)"/g),
  ].map(([, section, flight]) => section ?? flight);
  assert.deepEqual(order, [
    "opening",
    "flight-0",
    "services",
    ...["web", "flight-1", "ai", "flight-2", "design", "flight-3", "it"],
    ...["begin", "flight-4", "idea", "contact"],
  ]);
  const attributesOf = (id) => html.match(new RegExp(`id="${id}"[^>]*`))[0];
  assert.deepEqual(
    ["opening", "web", "ai", "design", "it", "contact"].map(
      (id) => attributesOf(id).match(/data-position="(\d)"/)?.[1],
    ),
    ["0", "1", "2", "3", "4", "5"],
  );
  assert.doesNotMatch(attributesOf("begin"), /data-position|data-picture/);
  assert.doesNotMatch(attributesOf("idea"), /data-position/);
  assert.match(attributesOf("idea"), /data-picture="0"/);
  assert.match(html, /<div class="flight flight-4"><section[^>]*id="idea"/);
});

test("the name's meaning is English on every page and never breaks", () => {
  for (const page of Object.values(pages)) {
    const found = page.match(
      /“<span lang="en">Road\u00a0To\u00a0Future<\/span>”/g,
    );
    assert.equal(found?.length, 1);
  }
});

test("US-01/AC-6: RTF stands without Technologies once in each language", () => {
  for (const page of Object.values(pages)) {
    const visible = page.replace(/<!--.*?-->/gs, "").replace(/<[^>]*>/g, " ");
    assert.equal(visible.match(/RTF(?! Technologies)/g)?.length, 1);
  }
});

test("US-14: the line about writing is there, hidden", () => {
  for (const page of Object.values(pages)) {
    assert.match(
      page,
      /id="contact-title"[^\n]*\n\s*<p class="write" data-write hidden>[^<]+<\/p>/,
    );
  }
});

test("every page links to all three languages and marks its own", () => {
  for (const [lang, page] of Object.entries(pages)) {
    const links = [
      ...page.matchAll(/<a class="language" href="(.*?)" lang="(.*?)".*?>/g),
    ];
    assert.deepEqual(
      links.map(([, file, name]) => [name, file]),
      [
        ["az", "index.html"],
        ["en", "en.html"],
        ["ru", "ru.html"],
      ],
    );
    const current = links.filter(([tag]) => tag.includes("aria-current"));
    assert.deepEqual(
      current.map(([, , name]) => name),
      [lang],
    );
    assert.match(page, /<nav class="languages" aria-label="[^"]+">/);
  }
});

test("English and Russian have the review note, Azerbaijani has none", () => {
  assert.doesNotMatch(pages.az, /data-note|review-note/);
  assert.match(pages.en, /<html lang="en" data-note>/);
  assert.match(
    pages.en,
    />English text is awaiting review by a fluent reader\.</,
  );
  assert.match(pages.ru, /<html lang="ru" data-note>/);
  assert.match(pages.ru, />Текст ждёт проверки носителем языка\.</);
});

test("the settings come before the script that reads them", () => {
  for (const page of Object.values(pages)) {
    assert.match(
      page,
      /<script src="settings\.js"><\/script>\s*<script src="assets\/start\.js">/,
    );
  }
});

test("a new folder gets the settings file, which is empty so far", async () => {
  const bytes = await readFile(join(folder, "settings.js"));
  assert.deepEqual(bytes, await readRealSettings());
  assert.deepEqual([...bytes.subarray(0, 3)], [0xef, 0xbb, 0xbf]);

  const window = {};
  runInNewContext(emptySettings(bytes), { window });
  const settings = JSON.parse(JSON.stringify(window.RTF_SETTINGS));
  const none = { az: "", en: "", ru: "" };
  assert.deepEqual(settings, {
    telefon: "",
    whatsapp: "",
    email: "",
    unvan: none,
    is_saatlari: none,
    sosial: [],
    sayt_unvani: "",
    ingilis_yoxlanilib: false,
    rus_yoxlanilib: false,
    yoxlama: "Əə",
  });
});

test("the page has the name, the offer and the way to contact", () => {
  assert.match(html, /<html lang="az">/);
  assert.match(html, /<title>RTF Technologies: Sayt, mobil tətbiq, /);
  assert.match(
    html,
    /<h1 class="offer"><span class="motto">Gələcəyə yolunuzu qururuq<\/span> <span class="offer-line">Sayt, mobil tətbiq, /,
  );
  assert.match(html, /<a class="action" href="#contact">Əlaqə<\/a>/);
  // The line about writing speaks of calling, but it is hidden until it applies.
  const shown = html.replace(/<p class="write" .*?<\/p>/, "");
  assert.doesNotMatch(shown, /RFT|tel:|Zəng/);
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
    /<span class="offer-line">A &lt;b&gt;&quot;и&quot; <span class="nowrap">ИТ-поддержка<\/span> &amp; ещё<\/span><\/h1>/,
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
  const foreign = join(other, "ru.html");
  await writeFile(foreign, "theirs");
  await assert.rejects(buildSite(other), /ru.html is not from this build/);
  await rm(foreign);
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

test("I-88: the narrow action in the header stands after the rule it narrows", async () => {
  const css = await readFile(join(folder, "assets/site.css"), "utf8");
  // Both are equally strong, so the order of the style files decides.
  const paddings = [
    ...css.matchAll(/\.header \.action\[data-call\]\{([^}]*)\}/g),
  ].map(([, rules]) => /padding(?:-inline)?:[^;]*/.exec(rules)?.[0]);
  assert.deepEqual(paddings, [
    "padding:0 var(--space-3)",
    "padding-inline:8px",
  ]);
});

test("I-87: no line of the text holds the page when the typeface arrives late", async () => {
  const css = await readFile(join(folder, "assets/site.css"), "utf8");
  assert.match(css, /[}]\.text\{[^}]*overflow-anchor:none/);
});
