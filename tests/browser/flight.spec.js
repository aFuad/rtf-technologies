/** The flight in the real page: US-10, US-04/AC-6 and AC-7, TS-24 to TS-29. */
import { LOW, PHONE, at, expect, fadesIn, test } from "./support/visit.js";

/** The longest time in which frames stay below a brightness, in ms. */
function longestBelow(seen, light) {
  let longest = 0;
  let since;
  for (const frame of seen) {
    if (frame.light >= light) since = undefined;
    else {
      since ??= frame.now;
      longest = Math.max(longest, frame.now - since);
    }
  }
  return longest;
}

for (const framesPerSecond of [60, 30]) {
  test(`one second after the last scroll the camera is there, at ${framesPerSecond} frames a second`, async ({
    open,
  }) => {
    const visit = await open();
    await visit.arrive();
    await visit.set({ frameTime: at(framesPerSecond) });
    // Jumps, short ways, turning back, and the ends of the page.
    for (const windows of [2.5, 0, 1, 1.6, 0.3, 0.5, 2.2, 1.9, 3.5, 0.9, 0]) {
      await visit.scrollTo(windows);
      await visit.pass(1000);
      const { position, target, veil } = await visit.state();
      expect(Math.abs(position - target), `${windows}`).toBeLessThan(0.005);
      expect(veil, `${windows}`).toBe(0);
      if (windows === 0) expect(target).toBe(0);
      else if (windows === 3.5) {
        // Already on the way to the next place.
        expect(target).toBeGreaterThan(1);
        expect(target).toBeLessThan(2);
      } else if (windows >= 2.3) expect(target).toBe(1);
      else {
        expect(target).toBeGreaterThan(0);
        expect(target).toBeLessThan(1);
      }
    }
  });
}

test("the same place is reached from above, from below and by a jump", async ({
  open,
}) => {
  const visit = await open();
  await visit.arrive();
  const positions = [];
  for (const [from, seconds] of [
    [0, 2],
    [2.5, 2],
    [2.5, 0.001],
  ]) {
    await visit.scrollTo(from);
    await visit.pass(1500);
    await visit.glideTo(1.3, seconds);
    await visit.pass(1500);
    positions.push((await visit.state()).position);
  }
  for (const position of positions) {
    expect(position).toBeGreaterThan(0.1);
    expect(position).toBeLessThan(0.99);
    expect(position).toBeCloseTo(positions[0], 6);
  }
});

test("the opening's text gets its ground when the camera leaves", async ({
  open,
}) => {
  const visit = await open();
  await visit.arrive();
  await visit.pass(500);
  const ground = () =>
    visit.page
      .locator("#opening .text")
      .evaluate((text) => Number(getComputedStyle(text, "::before").opacity));
  // It would shade the R while the camera rests above it.
  expect(await ground()).toBe(0);
  await visit.scrollTo(1.2);
  // The camera decides, not the scroll.
  expect(await ground()).toBe(0);
  await visit.pass(1500);
  expect(await ground()).toBe(1);
  await visit.scrollTo(0);
  await visit.pass(1500);
  expect(await ground()).toBe(0);
});

test("a slow way down is flown, without a fade", async ({ open }) => {
  const visit = await open();
  await visit.arrive();
  await visit.page.evaluate(() => {
    const start = performance.now();
    control.beforeFrame = (now) =>
      scrollTo(0, Math.min(2.5, (now - start) / 2000) * innerHeight);
  });
  await visit.pass(6500);
  const seen = await visit.get("seen");
  expect(fadesIn(seen)).toBe(0);
  const positions = seen.map(({ position }) => position);
  expect(positions).toEqual(positions.toSorted((a, b) => a - b));
  expect(positions.at(-1)).toBe(1);
  // Every part of the way is seen.
  const steps = positions.slice(1).map((value, i) => value - positions[i]);
  expect(Math.max(...steps)).toBeLessThan(0.03);
});

test("20 seconds of restless scrolling are never dark for long", async ({
  open,
}) => {
  const visit = await open();
  await visit.arrive();
  await visit.set({ seen: [] });
  await visit.page.evaluate(() => {
    const start = performance.now();
    // Torn across two flights, and never at rest at the ends either.
    control.beforeFrame = (now) => {
      const seconds = (now - start) / 1000;
      const end = seconds % 0.7 < 0.35 ? 0.2 : 4.4;
      scrollTo(0, (end + (seconds % 0.35)) * innerHeight);
    };
  });
  await visit.pass(8000);
  // Slow enough for a change of quality in the middle.
  await visit.set({ frameTime: at(26) });
  await visit.pass(6000);
  await visit.set({ frameTime: at(60) });
  await visit.pass(6000);

  const seen = await visit.get("seen");
  expect(seen.at(-1).level).not.toBe("high");
  expect(fadesIn(seen), "the test reaches fades").toBeGreaterThan(5);
  expect(longestBelow(seen, 0.001)).toBeLessThanOrEqual(250);
  expect(longestBelow(seen, 0.5)).toBeLessThanOrEqual(400);
  const starts = seen.filter(
    ({ light }, i) => i > 0 && light < 1 && seen[i - 1].light === 1,
  );
  for (const { now } of starts) {
    const within = starts.filter((s) => s.now >= now && s.now < now + 1000);
    expect(within.length).toBeLessThanOrEqual(3);
  }
});

test("in a hidden tab nothing is drawn, and it goes on without a leap", async ({
  open,
}) => {
  const visit = await open();
  await visit.arrive();
  await visit.scrollTo(1);
  await visit.pass(120);
  const before = await visit.state();
  expect(before.position).toBeLessThan(before.target - 0.02);
  const pictures = await visit.get("pictures");
  await visit.hide(true);
  await visit.pass(30_000);
  expect(await visit.get("pictures")).toBe(pictures);

  await visit.hide(false);
  await visit.pass(40);
  const after = await visit.state();
  expect(await visit.get("pictures")).toBeGreaterThan(pictures);
  expect(after.position - before.position).toBeLessThan(0.05);
  expect(after.time - before.time).toBeLessThan(0.05);
  await visit.pass(1000);
  const { position, target } = await visit.state();
  expect(position).toBeCloseTo(target, 2);
  expect(await visit.data()).toMatchObject({ view: "3d", level: "high" });
});

for (const [name, windows, section] of [
  ["the opening", 0, "opening"],
  ["the flight", 1.4, "web"],
  ["the web place", 2.5, "web"],
]) {
  test(`turning the phone at ${name} keeps the section, with one fade`, async ({
    open,
  }) => {
    const visit = await open({ size: PHONE, touch: true });
    await visit.arrive();
    await visit.scrollTo(windows);
    await visit.pass(2000);
    for (const [size, kind] of [
      [LOW, "low"],
      [PHONE, "phone"],
    ]) {
      await visit.recordFromHere();
      await visit.resize(size);
      await visit.pass(1500);
      expect(await visit.data()).toMatchObject({ kind, view: "3d" });
      expect(await visit.section()).toBe(section);
      const seen = await visit.get("seen");
      expect(fadesIn(seen)).toBe(1);
      expect(seen.at(-1)).toMatchObject({
        light: 1,
        position: section === "web" ? 1 : 0,
      });
      const canvas = visit.page.locator("canvas");
      expect(await canvas.boundingBox()).toMatchObject(size);
      const shape = await canvas.evaluate((c) => c.width / c.height);
      expect(shape).toBeCloseTo(size.width / size.height, 2);
    }
  });
}

test("a window dragged across 700 px keeps the section", async ({ open }) => {
  const visit = await open({ size: { width: 760, height: 720 } });
  await visit.arrive();
  await visit.scrollTo("web");
  await visit.pass(1500);
  const kinds = new Set();
  for (let width = 740; width >= 660; width -= 20) {
    await visit.resize({ width, height: 720 });
    await visit.pass(100);
    kinds.add((await visit.data()).kind);
    expect(await visit.section()).toBe("web");
  }
  await visit.pass(1500);
  expect([...kinds]).toEqual(["desktop", "phone"]);
  expect(await visit.state()).toMatchObject({ position: 1, veil: 0 });
});

test("a phone's address bar slides away: nothing switches", async ({
  open,
}) => {
  // 590 px without the bar's strip is a short phone, 646 px would be a normal
  // one. The small window height (svh) stays 590 all the time.
  const strip = 56;
  let browser;
  const setStrip = (difference) =>
    browser.send("Emulation.setSmallViewportHeightDifferenceOverride", {
      difference,
    });
  const visit = await open({ size: { width: 390, height: 590 }, touch: true });
  await visit.arrive();
  await visit.scrollTo(1);
  await visit.pass(2000);
  browser = await visit.page.context().newCDPSession(visit.page);
  const scrolled = () => visit.page.evaluate(() => scrollY);
  const before = {
    scrolled: await scrolled(),
    data: await visit.data(),
    state: await visit.state(),
  };
  await visit.set({ seen: [] });

  await setStrip(strip);
  await visit.resize({ width: 390, height: 590 + strip });
  const height = await visit.page.evaluate(() => {
    const ruler = document.createElement("div");
    ruler.style.height = "100svh";
    document.body.append(ruler);
    const { height: small } = ruler.getBoundingClientRect();
    ruler.remove();
    return [small, innerHeight];
  });
  expect(height, "the browser plays the address bar").toEqual([590, 646]);
  await visit.pass(1000);

  expect(before.data.kind).toBe("short");
  expect(await visit.data()).toEqual(before.data);
  expect(await scrolled()).toBe(before.scrolled);
  const { position } = await visit.state();
  expect(position).toBe(before.state.position);
  expect(fadesIn(await visit.get("seen"))).toBe(0);
});

for (const stopped of [false, true]) {
  test(`CR-2 of T-001: the strip above the page grows, and the picture follows at once${stopped ? ", also stopped" : ""}`, async ({
    open,
  }) => {
    const visit = await open({ size: PHONE, touch: true });
    await visit.arrive();
    if (stopped) await visit.stopControl.click();
    const pictures = await visit.get("pictures");
    const buffer = () =>
      visit.page.locator("canvas").evaluate((c) => [c.width, c.height]);
    const size = await buffer();
    await visit.page.evaluate(() =>
      document.documentElement.style.setProperty("--page-top", "62px"),
    );
    // No time has passed, so this is no frame of the flight.
    await expect.poll(() => visit.get("pictures")).toBe(pictures + 1);
    expect(await buffer()).toEqual(size);
    const header = await visit.page.locator(".header").boundingBox();
    expect(header.y).toBe(62);
  });
}

test("the page follows wheel and keys at once", async ({ open }) => {
  const visit = await open();
  await visit.arrive();
  await visit.page.mouse.move(600, 400);
  const scrolled = () => visit.page.evaluate(() => scrollY / innerHeight);
  const heard = visit.page.evaluate(
    () =>
      new Promise((done) =>
        addEventListener("wheel", () => done(), { once: true }),
      ),
  );
  await visit.page.mouse.wheel(0, 300);
  await heard;
  // Softly, but in less than half a second.
  await visit.pass(100);
  expect(await scrolled()).toBeGreaterThan(0.2);
  await visit.pass(350);
  await expect.poll(scrolled).toBeCloseTo(300 / 800, 2);
  const { length } = await visit.place();
  await visit.page.keyboard.press("End");
  await expect.poll(scrolled).toBeCloseTo(length - 1, 1);
  await visit.page.keyboard.press("Home");
  await expect.poll(scrolled).toBe(0);
  await visit.page.keyboard.press("PageDown");
  await expect.poll(scrolled).toBeGreaterThan(0.8);
  const { scrolled: before } = await visit.place();
  await visit.page.keyboard.press("Space");
  await expect.poll(scrolled).toBeGreaterThan(before + 0.8);
});
