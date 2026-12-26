import assert from "node:assert/strict";
import { test } from "node:test";
import {
  isChecked,
  languageAddress,
  opensStill,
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

/**
 * The page around the language links: sections by id, each with its box in
 * pixels, in a window of 800.
 */
function stage(t, { long = false, hash = "", boxes }) {
  let scrolled = 0;
  const listeners = {};
  const link = {
    href: "ru.html",
    getAttribute: () => link.href,
    setAttribute: (name, value) => (link.href = value),
    hasAttribute: () => false,
    addEventListener: (type, listener) => (listeners[type] = listener),
  };
  const page = {
    link,
    stopped: false,
    dataset: long ? { length: "long" } : {},
    scrollTo: (to) => (scrolled = to),
    get scrolled() {
      return scrolled;
    },
    click: () => listeners.click({}),
    load: () => listeners.load(),
  };
  const stop = { hasAttribute: () => page.stopped, addEventListener() {} };
  const header = { getBoundingClientRect: () => ({ bottom: 100 }) };
  const sections = Object.entries(boxes).map(([id, box]) => ({
    id,
    dataset: { position: box.position },
    closest: () => (box.inFlight ? {} : null),
    getBoundingClientRect: () => ({
      top: box.top - scrolled,
      height: box.height,
    }),
  }));
  const globals = {
    document: {
      documentElement: { dataset: page.dataset },
      querySelector: (name) => (name === ".stop" ? stop : header),
      querySelectorAll: (name) => (name === ".language" ? [link] : sections),
    },
    location: { hash },
    addEventListener: (type, listener) => (listeners[type] = listener),
    getComputedStyle: () => ({ getPropertyValue: () => " 16px" }),
    innerHeight: 800,
    scrollBy: ({ top }) => (scrolled += top),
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
  return page;
}

test("a stop is kept when the 3D is lost while it is stopped", (t) => {
  const boxes = { web: { top: 0, height: 800, position: "1" } };
  const page = stage(t, { boxes });
  startLanguages();
  page.stopped = true;
  page.dataset.reason = "context-lost"; // in place of "stopped"
  page.click();
  assert.equal(page.link.href, "ru.html?still#web");
});

/** The end of a long page: "where to start", the climb of 1000, contact. */
const END = {
  begin: { top: 0, height: 500 },
  idea: { top: 1100, height: 200, inFlight: true },
  contact: { top: 1500, height: 800, position: "5" },
};

test("US-06/AC-3, US-13/AC-5: the link names the section, also in the climb", (t) => {
  const page = stage(t, { long: true, boxes: END });
  startLanguages();
  const at = (scrolled) => {
    page.scrollTo(scrolled);
    page.link.href = "ru.html";
    page.click();
    return page.link.href;
  };
  assert.equal(at(99), "ru.html#begin");
  // A flight belongs to where it leads, until the idea comes into the window.
  assert.equal(at(200), "ru.html#contact");
  assert.equal(at(301), "ru.html#idea");
  assert.equal(at(1099), "ru.html#idea");
  assert.equal(at(1100), "ru.html#contact");
});

test("US-13/AC-5: an address with the idea shows it in the middle", (t) => {
  const page = stage(t, { long: true, hash: "#idea", boxes: END });
  page.scrollTo(1100); // where the browser goes
  startLanguages();
  assert.equal(page.scrolled, 800); // 300 above it and below it
  page.load();
  assert.equal(page.scrolled, 800);
});

test("a browser that goes to the section late is corrected as well", (t) => {
  const page = stage(t, { long: true, hash: "#idea", boxes: END });
  startLanguages();
  assert.equal(page.scrolled, 0);
  page.scrollTo(1100);
  page.load();
  assert.equal(page.scrolled, 800);
});

test("a text too long for the middle begins below the header", (t) => {
  const idea = { ...END.idea, height: 700 };
  const page = stage(t, {
    long: true,
    hash: "#idea",
    boxes: { ...END, idea },
  });
  page.scrollTo(1100);
  startLanguages();
  assert.equal(page.scrolled, 1100 - 116);
});

test("other addresses, and the short page, stay where the browser went", (t) => {
  for (const [long, hash, to] of [
    [true, "#contact", 1500],
    [false, "#idea", 1100],
    [true, "#idea", 700], // back in the history
  ]) {
    const page = stage(t, { long, hash, boxes: END });
    page.scrollTo(to);
    startLanguages();
    page.load();
    assert.equal(page.scrolled, to);
  }
});
