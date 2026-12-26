import assert from "node:assert/strict";
import { test } from "node:test";
import {
  isChecked,
  languageAddress,
  opensStill,
  sectionAt,
  startLanguages,
  withoutStill,
} from "../../src/app/language.js";

test("only the word true marks a language as checked", () => {
  const settings = { ingilis_yoxlanilib: true, rus_yoxlanilib: false };
  assert.equal(isChecked(settings, "en"), true);
  assert.equal(isChecked(settings, "ru"), false);
  for (const value of [false, "true", "yes", "bəli", 1, {}, null, undefined]) {
    assert.equal(isChecked({ rus_yoxlanilib: value }, "ru"), false);
  }
});

test("a missing or damaged settings file leaves the review note", () => {
  for (const settings of [undefined, null, "", "text", 5, [], {}]) {
    assert.equal(isChecked(settings, "en"), false);
    assert.equal(isChecked(settings, "ru"), false);
  }
});

test("motion stays stopped after a switch and on Back, not after a reload", () => {
  const still = { still: true };
  const opens = (type, search, state) => opensStill({ type, search, state });
  assert.equal(opens("navigate", "", null), false);
  assert.equal(opens("navigate", "?still", null), true);
  assert.equal(opens("navigate", "?view=3d&still", null), true);
  assert.equal(opens("back_forward", "", still), true);
  assert.equal(opens("back_forward", "", null), false);
  assert.equal(opens("reload", "", still), false);
  assert.equal(opens("reload", "?still", still), false);
  assert.equal(opens(undefined, "", null), false);
  // Something else in the history or the address means nothing.
  assert.equal(opens("back_forward", "", { still: "yes" }), false);
  assert.equal(opens("navigate", "?view=still", null), false);
});

test("the address keeps everything but the mark for stopped motion", () => {
  const check = (before, after) => assert.equal(withoutStill(before), after);
  check("https://a.az/en.html?still#web", "https://a.az/en.html#web");
  check("https://a.az/en.html?still", "https://a.az/en.html");
  check("https://a.az/?view=3d&still#ai", "https://a.az/?view=3d#ai");
  check("https://a.az/?q=a%20b#still", "https://a.az/?q=a%20b#still");
  check("file:///C:/RTF%20sayt/ru.html?still", "file:///C:/RTF%20sayt/ru.html");
});

test("a flight belongs to the section it leads to", () => {
  const sections = [
    { id: "opening", bottom: 1000 },
    { id: "web", bottom: 3500 }, // from 2500: a flight of 1500 before it
    { id: "contact", bottom: 4500 },
  ];
  assert.equal(sectionAt(sections, 500), "opening");
  assert.equal(sectionAt(sections, 999), "opening");
  assert.equal(sectionAt(sections, 1000), "web");
  assert.equal(sectionAt(sections, 2000), "web");
  assert.equal(sectionAt(sections, 3499), "web");
  assert.equal(sectionAt(sections, 3500), "contact");
  // Pulled past the end of the page.
  assert.equal(sectionAt(sections, 4600), "contact");
});

test("a language link names the section, but not the opening", () => {
  assert.equal(languageAddress("en.html", "opening", false), "en.html");
  assert.equal(languageAddress("en.html", "web", false), "en.html#web");
  assert.equal(
    languageAddress("ru.html", "contact", true),
    "ru.html?still#contact",
  );
  assert.equal(
    languageAddress("index.html", "opening", true),
    "index.html?still",
  );
});

test("a stop is kept when the 3D is lost while it is stopped", (t) => {
  const link = {
    href: "ru.html",
    listeners: {},
    getAttribute: () => link.href,
    setAttribute: (name, value) => (link.href = value),
    hasAttribute: () => false,
    addEventListener: (type, listener) => (link.listeners[type] = listener),
  };
  let stopped = false;
  const dataset = {};
  const stop = {
    hasAttribute: () => stopped,
    addEventListener: () => {},
  };
  const section = { id: "web", getBoundingClientRect: () => ({ bottom: 800 }) };
  const globals = {
    document: {
      documentElement: { dataset },
      querySelector: () => stop,
      querySelectorAll: (name) => (name === ".language" ? [link] : [section]),
    },
    addEventListener: () => {},
    innerHeight: 800,
    setTimeout: () => {},
  };
  for (const [name, value] of Object.entries(globals)) {
    const old = Object.getOwnPropertyDescriptor(globalThis, name);
    Object.defineProperty(globalThis, name, {
      value,
      configurable: true,
      writable: true,
    });
    t.after(() =>
      old
        ? Object.defineProperty(globalThis, name, old)
        : delete globalThis[name],
    );
  }
  startLanguages();

  stopped = true;
  dataset.reason = "context-lost"; // in place of "stopped"
  link.listeners.click({});
  assert.equal(link.href, "ru.html?still#web");
});
