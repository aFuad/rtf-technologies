import assert from "node:assert/strict";
import { test } from "node:test";
import vm from "node:vm";
import {
  pageAddress,
  readNumber,
  readSettings,
} from "../../src/app/settings.js";
import { emptySettings, readRealSettings } from "./empty-settings.js";

const CHECK = { yoxlama: "Əə" };
const read = (entries) => readSettings({ ...CHECK, ...entries });
const OWN = "+994000000000".replace("994000", "994100");

test("US-08/AC-10: every accepted form gives the international number", () => {
  for (const typed of [
    "+994 10 000 00 00",
    "+994-10-000-00-00",
    "+994 (10) 000 00 00",
    "00994 10 000 00 00",
    "994100000000",
    "010 000 00 00",
    "(010) 000-00-00",
    "10 000 00 00",
    // Copied from a page: a mark for direction and a hard space.
    "\u202a+994\u00a010 000 00 00\u202c",
  ]) {
    assert.deepEqual(readNumber(typed), { number: OWN }, typed);
  }
  for (const [typed, number] of [
    ["+10 0000 0000", "+1000000000"],
    ["+100000000000000", "+100000000000000"],
    ["00100000000000", "+100000000000"],
  ]) {
    assert.deepEqual(readNumber(typed), { number }, typed);
  }
});

test("BR-07: what is doubtful is never dialled", () => {
  for (const [typed, reason] of [
    ["10 000 00 0", "count"],
    ["010 000 00 000", "count"],
    ["+994 10 000 00 0", "count"],
    ["+994 10 000 00 000", "count"],
    ["+10 000 00 00", "count"],
    ["+1000000000000000", "count"],
    // Another country without + or 00.
    ["100000000000", "count"],
    ["1", "count"],
    ["000 000 000", "count"],
    ["+994 010 000 000", "unreadable"],
    ["+0100000000", "unreadable"],
    ["000 100 00 00 00", "unreadable"],
    ["010 000 00 00, 010 000 00 01", "unreadable"],
    ["010.000.00.00", "unreadable"],
    ["++994 10 000 00 00", "unreadable"],
    ["+994 10 +000 00 00", "unreadable"],
    ["zəng edin", "unreadable"],
    ["<b>0100000000</b>", "unreadable"],
    ["javascript:alert(1)", "unreadable"],
    [100000000, "unreadable"],
    [["0100000000"], "unreadable"],
  ]) {
    assert.deepEqual(readNumber(typed), { reason }, String(typed));
  }
});

test("blank entries, also with only spaces, are no problem", () => {
  const blank = {
    telefon: "",
    whatsapp: " \u00a0 ",
    email: "\u200b",
    unvan: { az: "", en: " ", ru: "" },
    is_saatlari: "",
    sosial: ["", " "],
    sayt_unvani: " ",
    ingilis_yoxlanilib: false,
    rus_yoxlanilib: true,
  };
  const nothing = { values: { sosial: [] }, problems: [] };
  assert.deepEqual(read(blank), nothing);
  assert.deepEqual(read({}), nothing);
});

test("a missing or damaged file is one problem and never an error", () => {
  const thrower = Object.defineProperty({}, "telefon", {
    get() {
      throw new Error();
    },
  });
  for (const raw of [undefined, null, "", 5, [], thrower]) {
    assert.deepEqual(readSettings(raw), {
      values: { sosial: [] },
      problems: [{ entry: "file", reason: "missing" }],
    });
  }
});

test("emails: one address with a domain", () => {
  for (const email of ["ad@example.com", " numune.unvan.ad1@example.com "]) {
    assert.equal(read({ email }).values.email, email.trim());
  }
  for (const email of [
    "ad",
    "ad@example",
    "@example.com",
    "ad@@example.com",
    "ad@example.com, b@example.com",
    "ad @example.com",
    "ad@example.com?bcc=b@example.com",
    '"><b>@example.com',
    "javascript:alert(1)@example.com",
    `${"a".repeat(260)}@example.com`,
    5,
    {},
  ]) {
    const { values, problems } = read({ email });
    assert.equal(values.email, undefined, String(email));
    assert.deepEqual(problems, [{ entry: "email", reason: "wrong" }]);
  }
});

test("social links: each is judged on its own, and four are enough", () => {
  const good = (name) => `https://example.com/${name}`;
  const { values, problems } = read({
    sosial: [good("a"), "javascript:alert(1)", "", "example.com/b", good("@c")],
  });
  assert.deepEqual(values.sosial, [good("a"), good("@c")]);
  assert.deepEqual(problems, [
    { entry: "sosial", reason: "wrong", part: 2 },
    { entry: "sosial", reason: "wrong", part: 3 },
  ]);
  const five = read({ sosial: ["a", "b", "c", "d", "e"].map(good) });
  assert.equal(five.values.sosial.length, 4);
  assert.deepEqual(five.problems, [{ entry: "sosial", reason: "too-many" }]);
  // Without the brackets.
  assert.deepEqual(read({ sosial: good("a") }).values.sosial, [good("a")]);
});

test("only complete http and https addresses are links", () => {
  for (const link of [
    "javascript:alert(1)",
    "JAVASCRIPT:alert(1)//https://example.com",
    " java\nscript:alert(1)",
    "data:text/html,<b>",
    "file:///C:/a",
    "//example.com",
    "https:example.com",
    "https://localhost",
    "https://name:word@example.com/",
    "https://example.com@evil.example/",
    "https://example.com\\@evil.example/",
    "https://exa mple.com",
    "http://",
  ]) {
    assert.deepEqual(read({ sosial: [link] }).values.sosial, [], link);
    assert.equal(read({ sayt_unvani: link }).values.sayt_unvani, undefined);
  }
});

test("address and hours: 120 characters each, Azerbaijani for the rest", () => {
  assert.deepEqual(read({ unvan: { az: "Küçə 1" } }).values.unvan, {
    az: "Küçə 1",
  });
  const long = "ə".repeat(120);
  const { values, problems } = read({
    is_saatlari: { az: long, en: `${long}x`, ru: 9 },
    unvan: "<b>Küçə</b>",
  });
  assert.deepEqual(values.is_saatlari, { az: long });
  // It is text, and enters the page as text.
  assert.equal(values.unvan.az, "<b>Küçə</b>");
  assert.deepEqual(problems, [
    { entry: "is_saatlari", reason: "too-long", part: "en" },
    { entry: "is_saatlari", reason: "unreadable", part: "ru" },
  ]);
});

test("the site address is its folder, whichever page was typed", () => {
  for (const [typed, site] of [
    ["https://example.com", "https://example.com/"],
    ["https://example.com/rtf", "https://example.com/rtf/"],
    ["https://example.com/rtf/en.html?a#b", "https://example.com/rtf/"],
  ]) {
    assert.equal(read({ sayt_unvani: typed }).values.sayt_unvani, site);
  }
  assert.equal(
    pageAddress("https://example.com/", "index.html"),
    "https://example.com/",
  );
  assert.equal(
    pageAddress("https://example.com/", "ru.html"),
    "https://example.com/ru.html",
  );
});

test("language marks and the check of the encoding", () => {
  assert.deepEqual(
    readSettings({ ingilis_yoxlanilib: "true", rus_yoxlanilib: 1 }).problems,
    ["ingilis_yoxlanilib", "rus_yoxlanilib", "yoxlama"].map((entry) => ({
      entry,
      reason: "wrong",
    })),
  );
});

test("a changed name is reported, unless it is blank", () => {
  const { values, problems } = read({
    Telefon: "010 000 00 00",
    Email: "",
    unvan: { az: "Küçə 1", EN: "Street 1", RU: " " },
  });
  assert.equal(values.telefon, undefined);
  assert.deepEqual(
    problems,
    ["EN", "Telefon"].map((part) => ({
      entry: "name",
      reason: "unknown",
      part,
    })),
  );
});

test("US-08/AC-7: the real file without any one quote or comma", async () => {
  const source = emptySettings(await readRealSettings());
  let damaged = 0;
  for (const { index } of source.matchAll(/["',]/g)) {
    const window = {};
    try {
      vm.runInNewContext(source.slice(0, index) + source.slice(index + 1), {
        window,
      });
    } catch {
      damaged += 1;
    }
    const { problems } = readSettings(window.RTF_SETTINGS);
    if (!window.RTF_SETTINGS) assert.equal(problems[0].entry, "file");
  }
  assert.ok(damaged > 20);
});

test("I-97: the tests refuse to run a settings file with anything added", async () => {
  const bytes = await readRealSettings();
  assert.match(emptySettings(bytes), /^\/\/ RTF TECHNOLOGIES/);
  for (const added of ["\nfor (;;);", "\n// 000", " "]) {
    assert.throws(
      () => emptySettings(Buffer.concat([bytes, Buffer.from(added)])),
      /settings\.js is not the empty file/,
    );
  }
});

test("US-08/AC-5: the file warns and explains every entry", async () => {
  const source = (await readRealSettings()).toString("utf8");
  assert.match(source, /BURAYA KOD YAZMAYIN/);
  assert.match(source, /HAMI GÖRƏCƏK[^]*Git tarixçəsində qalır/);
  // Each entry stands under a comment, or under another entry that has one.
  const entries = source.match(/^ {2}\w+(?=:)/gm).map((name) => name.trim());
  assert.equal(entries.length, 10);
  for (const name of entries.filter((entry) => entry !== "rus_yoxlanilib")) {
    assert.match(source, new RegExp(`//.*\\n  ${name}:`), name);
  }
});
