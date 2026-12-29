/** After a hard push the page rests at the next text, and goes on when asked. */
import { setTimeout } from "node:timers/promises";
import { DESKTOP, PHONE, expect, fadesIn, test } from "./support/visit.js";

/** Tops of the sections in pixels, as the page is scrolled to them. */
const tops = (page) =>
  page.evaluate(() =>
    [...document.querySelectorAll("[data-section]")]
      .filter((section) => !section.closest(".flight"))
      .map((section) =>
        Math.round(section.getBoundingClientRect().top + scrollY),
      ),
  );

/** Waits until the page has stood still for a while. */
async function rest(page) {
  return page.evaluate(async () => {
    let still = 0;
    let last = scrollY;
    while (still < 400) {
      await new Promise((done) => setTimeout(done, 50));
      still = scrollY === last ? still + 50 : 0;
      last = scrollY;
    }
    return scrollY;
  });
}

/** A touchpad: hard at first, then only what rolls out. */
async function push(page, first) {
  for (let size = first; Math.abs(size) > 4; size *= 0.93) {
    await page.mouse.wheel(0, size);
    await page.waitForTimeout(8);
  }
}

test("a hard push of the touchpad ends at the next text, both ways", async ({
  open,
}) => {
  const { page } = await open({ size: DESKTOP, realTime: true });
  await page.mouse.move(600, 400);
  const [, first, second] = await tops(page);
  for (const [size, top] of [
    [400, first],
    [400, second],
    [-400, first],
  ]) {
    await push(page, size);
    expect(Math.abs((await rest(page)) - top), `at ${top}`).toBeLessThan(2);
  }
});

test("the city stays bright from text to text", async ({ open }) => {
  const visit = await open({ size: DESKTOP });
  await visit.arrive();
  await visit.pass(1000);
  const { page } = visit;
  await page.mouse.move(600, 400);
  const [, ...texts] = await tops(page);
  for (const top of texts.slice(0, 4)) {
    await visit.recordFromHere();
    for (let turn = 0; turn < 8; turn++) await page.mouse.wheel(0, 400);
    await visit.pass(3000);
    const place = await page.evaluate(() => scrollY);
    expect(Math.abs(place - top), `at ${top}`).toBeLessThan(2);
    expect(fadesIn(await visit.get("seen")), `to ${top}`).toBe(0);
    // The wheel's own time is real: a pause, so that the next push is new.
    await setTimeout(700);
  }
});

test("turn by turn the wheel goes through the whole page", async ({ open }) => {
  const { page } = await open({ size: DESKTOP, realTime: true });
  await page.mouse.move(600, 400);
  const length = await page.evaluate(
    () => document.documentElement.scrollHeight - innerHeight,
  );
  for (let turned = 0; turned < length * 1.3; turned += 400) {
    await page.mouse.wheel(0, 400);
    await page.waitForTimeout(200);
  }
  expect(Math.abs((await rest(page)) - length)).toBeLessThan(2);
});

/** Milliseconds between two turns of an even push. */
const PACE = 16;

/**
 * Turns of the wheel at an even pace. The browser is told when each one came,
 * so a busy computer does not change the pace.
 */
async function roll(page, sizes) {
  const wheel = await page.context().newCDPSession(page);
  const start = Date.now() / 1000;
  for (const [index, deltaY] of sizes.entries()) {
    await wheel.send("Input.dispatchMouseEvent", {
      type: "mouseWheel",
      x: 600,
      y: 400,
      deltaX: 0,
      deltaY,
      timestamp: start + (index * PACE) / 1000,
    });
  }
}
const repeat = (count, size) => Array(count).fill(size);

/** Puts the page so many pixels above the first text, and returns its top. */
async function startAbove(page, way) {
  const [, first] = await tops(page);
  await page.evaluate(
    (top) => scrollTo({ top, behavior: "instant" }),
    first - way,
  );
  expect(Math.abs((await rest(page)) - (first - way))).toBeLessThan(2);
  return first;
}

test("a push that slows down and then goes on evenly passes the text", async ({
  open,
}) => {
  const { page } = await open({ size: DESKTOP, realTime: true });
  // The text comes just after the push has slowed down.
  const first = await startAbove(page, 340);
  await roll(page, [...repeat(20, 15), ...repeat(150, 8)]);
  expect((await rest(page)) - first).toBeGreaterThan(500);
});

test("slow and even scrolling is not held at a text", async ({ open }) => {
  const { page } = await open({ size: DESKTOP, realTime: true });
  const first = await startAbove(page, 600);
  await roll(page, repeat(100, 10));
  // Not a turn is lost.
  expect(Math.abs((await rest(page)) - (first + 400))).toBeLessThan(3);
});

test("with motion stopped, a hard push is left to the browser", async ({
  open,
}) => {
  const visit = await open({ size: DESKTOP, realTime: true });
  const { page } = visit;
  await expect(visit.html).toHaveAttribute("data-view", "3d", {
    timeout: 20_000,
  });
  await visit.stopControl.click();
  await expect(visit.html).toHaveAttribute("data-reason", "stopped");
  const first = await startAbove(page, 300);
  await page.mouse.move(600, 400);
  for (let turn = 0; turn < 4; turn++) await page.mouse.wheel(0, 400);
  expect(Math.abs((await rest(page)) - (first + 1300))).toBeLessThan(3);
});

test("a key, and the wheel after it, are not held back", async ({ open }) => {
  const { page } = await open({ size: DESKTOP, realTime: true });
  await page.mouse.move(600, 400);
  await page.keyboard.press("End");
  const end = await rest(page);
  expect(end).toBeGreaterThan(5 * DESKTOP.height);
  await page.mouse.wheel(0, -100);
  expect(Math.abs((await rest(page)) - (end - 100))).toBeLessThan(2);
});

/**
 * A finger that moves up by `way` pixels in `time` ms, and lets go.
 * @param {() => Promise<any>} [resting] what is done while it rests for `RESTS`
 *   before it lets go; without this, it does not rest
 */
async function swipe(touch, way, time, resting) {
  const start = Date.now() / 1000;
  const send = (type, y, after) =>
    touch.send("Input.dispatchTouchEvent", {
      type,
      touchPoints: y === undefined ? [] : [{ x: 200, y }],
      timestamp: start + after / 1000,
    });
  await send("touchStart", 720, 0);
  for (let part = 1; part <= 8; part++) {
    await send("touchMove", 720 - (way * part) / 8, (time * part) / 8);
  }
  if (resting) {
    await setTimeout(RESTS);
    await resting();
  }
  await send("touchEnd", undefined, time + (resting ? RESTS : 5));
}
/** Milliseconds. */
const RESTS = 600;

test("a hard flick of the finger ends at the next text", async ({ open }) => {
  const { page } = await open({ size: PHONE, touch: true, realTime: true });
  const all = await tops(page);
  const touch = await page.context().newCDPSession(page);
  for (const top of all.slice(1, 5)) {
    await swipe(touch, 560, 80);
    expect(Math.abs((await rest(page)) - top), `at ${top}`).toBeLessThan(3);
  }
});

test("a slow finger moves the page freely", async ({ open }) => {
  const { page } = await open({ size: PHONE, touch: true, realTime: true });
  const touch = await page.context().newCDPSession(page);
  await swipe(touch, 300, 1500);
  const place = await rest(page);
  expect(place).toBeGreaterThan(200);
  expect(place).toBeLessThan(700);
});

test("a fast finger that rests before it lifts leaves the page there", async ({
  open,
}) => {
  const visit = await open({ size: PHONE, touch: true, realTime: true });
  const { page } = visit;
  const touch = await page.context().newCDPSession(page);
  const wasFast = await page.evaluateHandle(() => {
    const seen = { flick: false };
    new MutationObserver(() => {
      seen.flick ||= document.documentElement.hasAttribute("data-flick");
    }).observe(document.documentElement, { attributeFilter: ["data-flick"] });
    return seen;
  });
  let place;
  await swipe(touch, 400, 80, async () => {
    place = await page.evaluate(() => scrollY);
  });
  // Without the rest, it would have been a flick.
  expect(await wasFast.evaluate(({ flick }) => flick)).toBe(true);
  expect(await visit.data()).not.toHaveProperty("flick");
  expect(place).toBeGreaterThan(200);
  expect(Math.abs((await rest(page)) - place)).toBeLessThan(2);
});
