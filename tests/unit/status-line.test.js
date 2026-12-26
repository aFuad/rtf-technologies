import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { test } from "node:test";
import { runInNewContext } from "node:vm";

const read = (name) =>
  readFile(new URL(`../../tools/${name}`, import.meta.url), "utf8");
const STATUS_LINE = await read("status-line.js");
const SCENE_ACCESS = await read("scene-access.js");

const RUNNING = {
  level: "high",
  frames: { now: 41.9, average: 38.47, lowestFlight: 31.29, flights: 6 },
};

/** The little of a browser that the script touches. */
function openPage({ data = {}, before = "" } = {}) {
  const styles = new Map();
  const strip = { style: {}, textContent: "" };
  const page = { state: RUNNING, pageTopWrites: 0 };
  const window = {};
  Object.assign(window, {
    window,
    document: {
      documentElement: {
        dataset: data,
        style: {
          getPropertyValue: (name) => styles.get(name) ?? "",
          setProperty(name, value) {
            page.pageTopWrites++;
            styles.set(name, value);
          },
        },
      },
      createElement: () => strip,
      body: { prepend() {} },
    },
    setInterval: (tick) => (page.tick = tick),
    MutationObserver: class {
      constructor(callback) {
        page.changed = callback;
      }
      observe() {}
    },
  });
  runInNewContext(before, window);
  runInNewContext(STATUS_LINE, window);
  const scene = {
    viewChanged() {},
    inspect: {
      state() {
        if (!page.state) throw new Error("the scene is gone");
        return page.state;
      },
    },
  };
  return Object.assign(page, {
    window,
    scene,
    /** scene.js arrives and view.js starts it. */
    start(...options) {
      window.RTFScene = {
        start(...received) {
          page.received = received;
          return scene;
        },
      };
      return window.RTFScene.start(...options);
    },
    show(newData) {
      for (const key of Object.keys(data)) delete data[key];
      Object.assign(data, newData);
      page.changed();
    },
    text: () => strip.textContent.split("\n"),
    pageTop: () => styles.get("--page-top"),
  });
}

test("loading, then running, then given up: words and heights", () => {
  const page = openPage({ data: { view: "still" } });
  assert.deepEqual(page.text(), ["3D yüklənir"]);
  assert.equal(page.pageTop(), "26px");

  page.start();
  assert.deepEqual(page.text(), ["3D yüklənir"]);
  page.show({ view: "3d", level: "high" });
  assert.deepEqual(page.text(), [
    "3D işləyir · Keyfiyyət: yüksək",
    "Saniyədə 41 kadr · Ortalama: 38,4",
    "Ən yavaş uçuş: 31,2 · Uçuş sayı: 6",
  ]);
  assert.equal(page.pageTop(), "62px");

  page.state = {
    level: "low",
    frames: { now: 18, average: 22.6, lowestFlight: 17.9, flights: 4 },
  };
  page.tick();
  // The page takes the scene away when it has given up.
  page.state = undefined;
  page.show({ view: "still", reason: "too-slow", level: "low" });
  page.tick();
  assert.deepEqual(page.text(), [
    "3D yoxdur",
    "Səbəb: 3D yavaş işlədi",
    "Son ölçü · Keyfiyyət: aşağı",
    "Saniyədə 18 kadr · Ortalama: 22,6",
    "Ən yavaş uçuş: 17,9 · Uçuş sayı: 4",
  ]);
  assert.equal(page.pageTop(), "98px");
});

test("3D that was never shown: only the reason, no level, no number", () => {
  const reasons = {
    "reduced-motion": "hərəkət telefonda azaldılıb",
    "no-webgl": "3D qrafika işləmir",
    software: "3D qrafika işləmir",
    "context-lost": "3D qrafika işləmir",
    "load-failed": "3D faylı yüklənmədi",
    timeout: "3D gec yükləndi",
    "too-slow": "3D yavaş işlədi",
    stopped: "hərəkəti siz dayandırdınız",
  };
  for (const [reason, words] of Object.entries(reasons)) {
    const page = openPage({ data: { view: "still", reason } });
    page.start();
    page.tick();
    assert.deepEqual(page.text(), ["3D başlamadı", `Səbəb: ${words}`]);
    assert.equal(page.pageTop(), "44px");
  }
});

test("numbers are cut off, not rounded; a dash when nothing is counted", () => {
  const page = openPage({ data: { view: "still" } });
  page.start();
  page.state = {
    level: "medium",
    frames: { now: 29.99, average: 29.46, lowestFlight: 0, flights: 0 },
  };
  page.show({ view: "3d" });
  assert.deepEqual(page.text(), [
    "3D işləyir · Keyfiyyət: orta",
    "Saniyədə 29 kadr · Ortalama: 29,4",
    "Ən yavaş uçuş: – · Uçuş sayı: 0",
  ]);
  for (const nothing of [undefined, null, NaN, Infinity]) {
    page.state = {
      level: "medium",
      frames: { now: 60, average: nothing, lowestFlight: nothing, flights: 0 },
    };
    page.tick();
    assert.match(page.text()[1], /Ortalama: –$/);
    assert.match(page.text()[2], /uçuş: – ·/);
  }
  // Every value with one decimal shows as itself.
  for (let tenths = 1; tenths <= 2400; tenths++) {
    page.state = {
      level: "medium",
      frames: { now: 60, average: tenths / 10, lowestFlight: 1, flights: 1 },
    };
    page.tick();
    const shown = page.text()[1].split("Ortalama: ")[1];
    assert.equal(shown, (tenths / 10).toFixed(1).replace(".", ","));
  }
});

test("the page is measured again only when the height changes", () => {
  const page = openPage({ data: { view: "still" } });
  page.start();
  page.show({ view: "3d" });
  const writes = page.pageTopWrites;
  page.state = { level: "high", frames: { ...RUNNING.frames, now: 50 } };
  page.tick();
  assert.match(page.text()[1], /50 kadr/);
  assert.equal(page.pageTopWrites, writes);
});

test("the page gets the scene itself, with viewChanged() and all the rest", () => {
  const page = openPage();
  assert.equal(page.start("canvas", "options", "more"), page.scene);
  assert.deepEqual(page.received, ["canvas", "options", "more"]);
});

test("a test that waits for the scene as well gets it, too", () => {
  const page = openPage({ data: { view: "still" }, before: SCENE_ACCESS });
  assert.equal(page.start("canvas"), page.scene);
  assert.deepEqual(page.received, ["canvas"]);
  assert.equal(page.window.sceneAccess.scene, page.scene);
  page.show({ view: "3d" });
  assert.match(page.text()[0], /^3D işləyir/);
});
