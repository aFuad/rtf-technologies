import assert from "node:assert/strict";
import { test } from "node:test";
import {
  allPictures,
  createStills,
  pictureAt,
  pictureFile,
  picturePlace,
  picturesNear,
  SHAPES,
  shapeOf,
} from "../../src/app/still.js";
import { cameraAt, cameraSet, CAMERA_SET_NAMES } from "../../src/stops.js";
import { windowKind } from "../../src/window-kind.js";
import { readArguments, viewOf } from "../../tools/still.mjs";

/** The page after the web section left out: IT, "where to start", idea, contact. */
const shortEnd = [
  { top: 0, height: 1, stop: 0 },
  { top: 1, height: 1, stop: 4 },
  { top: 2, height: 0.6, stop: 4 },
  { top: 2.6, height: 1, stop: 4, picture: 0 },
  { top: 3.6, height: 1, stop: 5 },
];
/** The same with the climb of 1.25 after "where to start". */
const longEnd = [
  ...shortEnd.slice(0, 3),
  { top: 3.2, height: 0.4, inFlight: true, stop: 4, picture: 0 },
  { top: 3.85, height: 1, stop: 5 },
];

test("on the long page the picture changes half-way through a flight", () => {
  const sections = [
    { top: 0, height: 1, stop: 0 },
    { top: 2.5, height: 1, stop: 1 },
  ];
  const at = (progress) =>
    pictureAt({ long: true, progress, scrolled: progress * 2.5, sections });
  assert.deepEqual([0, 0.49, 0.51, 1].map(at), [0, 0, 1, 1]);
});

test("on the short page it changes at the middle of the window", () => {
  const sections = [
    { top: 0, height: 1, stop: 0 },
    { top: 1, height: 1, stop: 1 },
  ];
  const at = (scrolled) => pictureAt({ long: false, scrolled, sections });
  assert.deepEqual([0, 0.49, 0.5, 2].map(at), [0, 0, 1, 1]);
});

test("under a notice longer than half the window it is still the opening", () => {
  const sections = [
    { top: 0.75, height: 1, stop: 0 },
    { top: 1.75, height: 1, stop: 1 },
  ];
  const at = (scrolled) => pictureAt({ long: false, scrolled, sections });
  assert.deepEqual([0, 0.2, 0.3, 1.3].map(at), [0, 0, 0, 1]);
});

test("US-13/AC-4 a: on the short page the idea has the opening's picture", () => {
  const at = (scrolled) =>
    pictureAt({ long: false, scrolled, sections: shortEnd });
  // IT, "where to start", the idea from its beginning to its end, contact.
  assert.deepEqual(
    [1, 2, 2.09, 2.11, 2.6, 3.09, 3.11, 3.6].map(at),
    [4, 4, 4, 0, 0, 0, 5, 5],
  );
});

test("US-13/AC-4 b: on the long page as long as the idea is the place", () => {
  const at = ([scrolled, progress]) =>
    pictureAt({ long: true, progress, scrolled, sections: longEnd });
  assert.deepEqual(
    [
      [2, 4], // "where to start"
      [2.15, 4], // in the climb, the idea still below the window
      [2.25, 4], // the idea is coming up
      [2.9, 4.4], // it is in the middle
      [3.3, 4.8], // its last lines
      [3.36, 4.9], // the middle is in the contact section
      [3.85, 5],
    ].map(at),
    [4, 4, 0, 0, 0, 5, 5],
  );
});

test("US-05/AC-8: unscrolled, only the first and the next are near", () => {
  const sections = [0, 1, 2, 3, 4, 5].map((top) => ({
    top,
    height: 1,
    stop: top,
  }));
  assert.deepEqual(picturesNear(0, sections), [0, 1]);
  assert.deepEqual(picturesNear(2, sections), [1, 2, 3]);
  // With flights the next section is still far away.
  const long = [0, 2.5, 4.5].map((top, stop) => ({ top, height: 1, stop }));
  assert.deepEqual(picturesNear(0, long), [0]);
});

test("near the idea the opening's picture is loaded, each one once", () => {
  // Someone who has come to contact directly does not have it yet.
  assert.deepEqual(picturesNear(3.85, longEnd), [0, 5]);
  assert.deepEqual(picturesNear(2, longEnd.slice(1)), [4, 0, 5]);
});

test("there are 27 pictures, as in architecture.md", () => {
  const pictures = allPictures();
  const files = new Set(pictures.map(({ file }) => file));
  assert.equal(files.size, 27);
  assert.equal(pictures.length, 27);
  const count = (stop) =>
    [...files].filter((file) => file.startsWith(`${stop}-`)).length;
  assert.deepEqual(
    ["opening", "web", "ai", "design", "it", "contact"].map(count),
    [7, 3, 3, 3, 3, 8],
  );
  for (const set of CAMERA_SET_NAMES) {
    for (let position = 0; position <= 5; position++) {
      assert.ok(files.has(pictureFile(position, set)), `${position}, ${set}`);
    }
  }
});

/** As the CSS in `opening.css` calculates it. */
function placed(position, set, width, height) {
  const place = picturePlace(position, set);
  const size = SHAPES[shapeOf(set)];
  const frame = place["--lens"]
    ? place["--lens"] * Math.min(width / place["--framed-as"], height)
    : Math.max(height, width / place["--covers"]);
  const high = frame * place["--picture-height"];
  const wide = (high * size.width) / size.height;
  return {
    top:
      height * (0.5 - place["--shift-y"]) - frame * (0.5 - place["--taken-y"]),
    left:
      width * (0.5 - place["--shift-x"]) - wide * (0.5 - place["--taken-x"]),
    wide,
    high,
    frame,
  };
}

const WINDOWS = [
  [320, 520],
  [320, 256],
  [360, 640],
  [390, 844],
  [768, 1024],
  [600, 490],
  [844, 390],
  [640, 360],
  [1000, 800],
  [1024, 1000],
  [1280, 800],
  [1440, 900],
  [1920, 1080],
  [2560, 700],
  [3440, 1000],
];

test("every picture covers every window", () => {
  for (const [width, height] of WINDOWS) {
    for (const note of [false, true]) {
      const set = cameraSet({
        width,
        height,
        note,
        ...windowKind(width, height),
      });
      for (let position = 0; position <= 5; position++) {
        const { top, left, wide, high } = placed(position, set, width, height);
        const where = `${width} x ${height}, ${set}, ${position}`;
        // Services on short phones: half a percent, as architecture.md accepts.
        assert.ok(top <= 0.001, `top ${top}: ${where}`);
        assert.ok(left <= 0.001, `left ${left}: ${where}`);
        assert.ok(left + wide >= width - 0.001, `right: ${where}`);
        assert.ok(top + high >= height - 0.001, `bottom: ${where}`);
      }
    }
  }
});

/** Where the camera's own axis lies in a window, and how large the city is. */
function seen(position, view, width) {
  const { fov, shift } = cameraAt(position, view);
  return {
    x: width * (0.5 - shift[0]),
    y: view.height * (0.5 - shift[1]),
    scale: view.height / Math.tan((fov * Math.PI) / 360),
  };
}

test("a picture lies exactly where the 3D stands", () => {
  for (const [width, height] of WINDOWS) {
    const kind = windowKind(width, height);
    const set = cameraSet({ width, height, ...kind });
    const shape = shapeOf(set);
    // Beyond these the picture is enlarged to cover the window.
    if (shape === "wide" && width > 2.7 * height) continue;
    if (shape === "tall" && width > 0.8 * height) continue;
    for (let position = 0; position <= 5; position++) {
      const picture = allPictures().find(
        ({ file }) => file === pictureFile(position, set),
      );
      const now = seen(position, { width, height, ...kind }, width);
      const taken = seen(position, viewOf(picture), SHAPES[shape].width);
      const { top, left, high } = placed(position, set, width, height);
      const zoom = high / SHAPES[shape].height;
      const where = `${width} x ${height}, position ${position}`;
      const near = (a, b) =>
        assert.ok(Math.abs(a - b) < 0.5, `${where}: ${a}, ${b}`);
      near(left + taken.x * zoom, now.x);
      near(top + taken.y * zoom, now.y);
      assert.ok(Math.abs((taken.scale * zoom) / now.scale - 1) < 0.001, where);
    }
  }
});

test("the picture tool takes all stops or some, and only knows a folder", () => {
  assert.equal(readArguments(["--out", "x"]).pictures.length, 27);
  assert.equal(
    readArguments(["opening", "--out", "x", "web"]).pictures.length,
    10,
  );
  assert.throws(() => readArguments([]), /--out/);
  assert.throws(() => readArguments(["--out", "x", "kitchen"]), /kitchen/);
});

// ---- loading and changing

const settle = () => new Promise((done) => setImmediate(done));

/** Pictures that arrive when the test says so, and a clock that it moves. */
function stage(t) {
  let now = 1000;
  const images = [];
  t.mock.timers.enable({ apis: ["setTimeout"] });
  t.mock.method(performance, "now", () => now);
  globalThis.Image = class {
    constructor() {
      this.dataset = {};
      this.style = { setProperty() {} };
      images.push(this);
    }
    decode() {
      return new Promise((done, fail) => Object.assign(this, { done, fail }));
    }
    remove() {
      this.removed = true;
    }
  };
  t.after(() => delete globalThis.Image);
  const picture = { dataset: {}, append() {} };
  let changes = 0;
  const stills = createStills(picture, () => changes++);
  stills.setCameras("wide");
  const find = (name) =>
    images.findLast(({ src }) => src.startsWith(`assets/still/${name}-`));
  return {
    stills,
    picture,
    find,
    loaded: () => images.map(({ src }) => src.match(/still\/(\w+)-/)[1]),
    async arrives(name) {
      find(name).done();
      await settle();
    },
    async fails(name) {
      find(name).fail(new Error("not there"));
      await settle();
    },
    wait(ms) {
      now += ms;
      t.mock.timers.tick(ms);
    },
    states: () =>
      Object.fromEntries(
        images
          .filter(({ dataset }) => dataset.state)
          .map(({ src, dataset }) => [
            src.match(/still\/(\w+)-/)[1],
            dataset.state,
          ]),
      ),
  };
}

test("nothing loads before the first paint, then what is due comes first", async (t) => {
  const { stills, loaded, arrives, picture, wait } = stage(t);
  stills.show(0, "seen", [0, 1]);
  assert.deepEqual(loaded(), []);
  stills.allow();
  assert.deepEqual(loaded(), ["opening"]);
  wait(300);
  await arrives("opening");
  assert.equal(picture.dataset.fade, "in");
  assert.deepEqual(loaded(), ["opening", "web"]);
});

test("a first picture within 100 ms does not fade", async (t) => {
  const { stills, arrives, picture, wait, states } = stage(t);
  stills.show(0, "seen", []);
  stills.allow();
  wait(60);
  await arrives("opening");
  assert.equal(picture.dataset.fade, "none");
  assert.deepEqual(states(), { opening: "shown" });
});

test("the old picture stays until the next has arrived", async (t) => {
  const { stills, arrives, picture, wait, states } = stage(t);
  stills.show(0, "seen", []);
  stills.allow();
  await arrives("opening");
  wait(1000);
  stills.show(1, "seen", []);
  assert.equal(picture.dataset.stop, 0);
  assert.deepEqual(states(), { opening: "shown" });
  await arrives("web");
  assert.equal(picture.dataset.stop, 1);
  assert.equal(picture.dataset.fade, "change");
  assert.deepEqual(states(), { opening: "under", web: "shown" });
});

test("fast scrolling: one change at once, then only the last one", async (t) => {
  const { stills, arrives, wait, states } = stage(t);
  stills.show(0, "seen", [1, 2, 3]);
  stills.allow();
  await arrives("opening");
  for (const name of ["web", "ai", "design"]) await arrives(name);
  wait(1000);
  stills.show(1, "seen", []);
  assert.equal(stills.shown, 1);
  wait(100);
  stills.show(2, "seen", []);
  wait(100);
  stills.show(3, "seen", []);
  assert.equal(stills.shown, 1);
  wait(199);
  assert.equal(stills.shown, 1);
  wait(1);
  assert.equal(stills.shown, 3);
  assert.deepEqual(states(), { web: "under", design: "shown" });
});

test("a picture that cannot be loaded leaves plain ground", async (t) => {
  const { stills, arrives, fails, wait, states, find, picture } = stage(t);
  stills.show(0, "seen", []);
  stills.allow();
  await arrives("opening");
  wait(1000);
  stills.show(1, "seen", [2]);
  await fails("web");
  assert.equal(picture.dataset.stop, 1);
  assert.equal(stills.ready, false);
  assert.deepEqual(states(), { opening: "leaving" });
  assert.equal(find("web").removed, true);
  // Neighbours still load.
  assert.ok(find("ai"));
});

test("US-05/AC-8: behind the 3D no picture is loaded", async (t) => {
  const { stills, arrives, loaded, picture } = stage(t);
  stills.show(0, "seen", []);
  stills.allow();
  await arrives("opening");
  for (const position of [0, 1, 2, 3, 4, 5]) {
    stills.show(position, "hidden", [position]);
  }
  assert.deepEqual(loaded(), ["opening"]);
  assert.equal(picture.dataset.stop, 5);
  // Stopped: only the one that is due.
  stills.show(3, "covered", [3]);
  assert.deepEqual(loaded(), ["opening", "design"]);
  assert.equal(stills.ready, false);
  await arrives("design");
  assert.equal(stills.ready, true);
});

test("other cameras: the old picture goes, and a late one is ignored", async (t) => {
  const { stills, find, states, picture } = stage(t);
  stills.show(0, "seen", []);
  stills.allow();
  const old = find("opening");
  stills.setCameras("tall");
  assert.equal(old.removed, true);
  const now = find("opening");
  assert.match(now.src, /opening-tall\.avif$/);
  old.done();
  await settle();
  assert.deepEqual(states(), {});
  now.done();
  await settle();
  assert.deepEqual(states(), { opening: "shown" });
  // The same picture in another place is not loaded again.
  stills.setCameras("tall-note");
  assert.equal(find("opening"), now);
  assert.equal(picture.dataset.stop, 0);
});
