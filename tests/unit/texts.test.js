import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { test } from "node:test";

const texts = Object.fromEntries(
  await Promise.all(
    ["az", "en", "ru"].map(async (lang) => {
      const file = new URL(`../../src/text/${lang}.json`, import.meta.url);
      return [lang, JSON.parse(await readFile(file, "utf8"))];
    }),
  ),
);

/** All texts of a language file, without their keys. */
const all = (value) =>
  typeof value === "string" ? [value] : Object.values(value).flatMap(all);

test("US-03/AC-2: each service in 60 words or fewer", () => {
  for (const [lang, { services }] of Object.entries(texts)) {
    const { title, ...others } = services;
    assert.deepEqual(Object.keys(others), ["web", "ai", "design", "it"]);
    for (const [name, { text }] of Object.entries(others)) {
      const words = text.match(/[\p{L}\p{N}][\p{L}\p{N}\u2011-]*/gu).length;
      assert.ok(words <= 60, `${lang}, ${name}: ${words}`);
    }
  }
});

test("no Russian line ends in a lone short word or begins with a dash", () => {
  // The list in ux-spec.md, "Texts: rules and file".
  const short =
    "а|в|во|и|к|ко|о|об|у|с|со|на|не|но|по|за|до|из|от|или|то|для|без|что|чем|как|её|их";
  const loose = new RegExp(
    `(?<![\\p{L}-])(?:${short}|\\p{Script=Cyrillic}) | —`,
    "iu",
  );
  for (const text of all(texts.ru)) {
    assert.doesNotMatch(text, loose);
    // The typeface has no such hyphen; `page.js` keeps the word together.
    assert.doesNotMatch(text, /(?<!\p{L})ИТ-/u);
  }
});

test("quotation marks of the language, and English ones round the name's meaning", () => {
  const meaning = "“Road\u00a0To\u00a0Future”";
  for (const [lang, text] of Object.entries(texts)) {
    const joined = all(text).join("\n");
    assert.equal(joined.split(meaning).length, 2, lang);
    const rest = joined.replace(meaning, "");
    assert.doesNotMatch(rest, lang === "ru" ? /["“”]/ : /["«»]/);
  }
});
