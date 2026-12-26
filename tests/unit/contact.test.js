import assert from "node:assert/strict";
import { test } from "node:test";
import {
  contactDetails,
  endsSelection,
  networkName,
  spaced,
} from "../../src/app/contact.js";
import { readSettings } from "../../src/app/settings.js";

const PHONE = "+994100000000";
const details = (entries, lang = "az") =>
  contactDetails(readSettings({ yoxlama: "Əə", ...entries }).values, lang);
/** Each row as its texts joined, "…" for a placeholder, "" for a gone one. */
const shown = (entries, lang) =>
  details(entries, lang).rows.map((row) =>
    row === "placeholder"
      ? "…"
      : row === "gone"
        ? ""
        : row.map(({ text }) => text).join("|"),
  );

test("US-02: the list in every state (S-03, TS-10)", () => {
  const all = {
    telefon: PHONE,
    whatsapp: PHONE,
    email: "ad@example.com",
    sosial: ["https://example.com/a", "https://www.instagram.com/a"],
    unvan: { az: "Küçə 1", en: "Street 1" },
    is_saatlari: { az: "00:00" },
  };
  const number = "+994 10 000 00 00";
  for (const [entries, rows] of [
    [{}, ["…", "…", "…", "…", "…", "…"]],
    [all, ["", number, all.email, "example.com|Instagram", "Küçə 1", "00:00"]],
    [{ telefon: PHONE, email: all.email }, ["", "", all.email, "", "", ""]],
    [{ email: all.email }, ["…", "…", all.email, "…", "…", "…"]],
    [{ whatsapp: PHONE }, ["…", number, "…", "…", "…", "…"]],
    [{ unvan: all.unvan }, ["…", "…", "…", "…", "Küçə 1", "…"]],
    [{ telefon: PHONE, email: "ad" }, ["", "", "", "", "", ""]],
    [{ telefon: "1", email: "ad" }, ["…", "…", "…", "…", "…", "…"]],
  ]) {
    assert.deepEqual(shown(entries), rows, JSON.stringify(entries));
    assert.equal(Boolean(details(entries).phone), entries.telefon === PHONE);
  }
  assert.equal(shown(all, "en")[4], "Street 1");
  assert.equal(shown(all, "ru")[4], "Küçə 1");
});

test("a text taken from Azerbaijani says so (BR-09, Q-2)", () => {
  const entries = { unvan: { az: "Küçə 1", en: "Street 1" } };
  const address = (lang) => details(entries, lang).rows[4];
  assert.deepEqual(address("az"), [{ text: "Küçə 1" }]);
  assert.deepEqual(address("en"), [{ text: "Street 1" }]);
  assert.deepEqual(address("ru"), [{ text: "Küçə 1", lang: "az" }]);
});

test("only a click at the end of a drag over the number does not call (Q-1)", () => {
  const at = (clientX, detail = 1) => ({ clientX, clientY: 10, detail });
  assert.equal(endsSelection(at(200), at(5), true), true);
  assert.equal(endsSelection(at(200), at(5), false), false);
  // A shaky or second click on a number that is selected already
  assert.equal(endsSelection(at(8), at(5), true), false);
  // Keyboard, screen reader
  assert.equal(endsSelection(at(0, 0), at(200), true), false);
  assert.equal(endsSelection(at(200), undefined, true), false);
});

test("US-14: the line about writing needs a phone and a way to write", () => {
  const canWrite = (entries) => details(entries).canWrite;
  const email = "ad@example.com";
  assert.equal(canWrite({ telefon: PHONE, email }), true);
  assert.equal(canWrite({ telefon: PHONE, whatsapp: PHONE }), true);
  assert.equal(canWrite({ telefon: PHONE }), false);
  assert.equal(canWrite({ telefon: PHONE, email: "ad" }), false);
  assert.equal(canWrite({ email, whatsapp: PHONE }), false);
});

test("links are safe, and their names contain what one sees", () => {
  for (const lang of ["az", "en", "ru"]) {
    const { phone, rows } = details(
      {
        telefon: PHONE,
        whatsapp: PHONE,
        email: "a+b@example.com",
        sosial: ["https://t.me/a"],
      },
      lang,
    );
    const links = [phone, ...rows.filter(Array.isArray).flat()];
    assert.deepEqual(
      links.map(({ href }) => href),
      [
        `tel:${PHONE}`,
        "https://wa.me/994100000000",
        "mailto:a%2Bb@example.com",
        "https://t.me/a",
      ],
    );
    for (const { name, text } of links) {
      if (name) assert.ok(name.endsWith(text) && name !== text, name);
    }
    assert.deepEqual(
      links.map(({ external = false }) => external),
      [false, true, false, true],
    );
  }
});

test("a network is known by its host only", () => {
  for (const [link, name] of [
    ["https://www.linkedin.com/company/a", "LinkedIn"],
    ["https://m.facebook.com/a", "Facebook"],
    ["https://x.com/a", "X"],
    ["https://netflix.com/a", "netflix.com"],
    ["https://instagram.com.example.org/", "instagram.com.example.org"],
    ["https://www.example.com/instagram.com", "example.com"],
  ]) {
    assert.equal(networkName(link), name);
  }
});

test("numbers of other countries keep their digits together", () => {
  assert.equal(spaced(PHONE), "+994 10 000 00 00");
  assert.equal(spaced("+1000000000"), "+1000000000");
});
