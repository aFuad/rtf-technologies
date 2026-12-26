/** What the visitor gets on slow devices: architecture.md, "Speed watch". */
import { PHONE, at, expect, fadesIn, test } from "./support/visit.js";

const NORMAL = at(60);
/** Long enough for any verdict and for the change that follows it. */
const LONG = 20_000;
/** In the middle of the descent, in windows. */
const MID_FLIGHT = 1.2;

/** Down to the lowest quality, resting at the opening. */
async function reachLowest(visit) {
  await visit.set({ frameTime: at(27) });
  await visit.passUntil(
    () => document.documentElement.dataset.level === "low",
    500,
  );
}

for (const framesPerSecond of [30, 28.5]) {
  test(`steady ${framesPerSecond} frames a second lose nothing`, async ({
    open,
  }) => {
    const visit = await open();
    await visit.arrive();
    await visit.set({ frameTime: at(framesPerSecond) });
    await visit.pass(LONG);
    expect(await visit.data()).toMatchObject({ view: "3d", level: "high" });
  });
}

test("a lower quality is less work, not only another name", async ({
  open,
}) => {
  // A screen finer than any limit in architecture.md, "Quality levels".
  const visit = await open({ density: 3 });
  await visit.arrive();
  await visit.scrollTo("web");
  await visit.pass(1500);
  const measured = {};
  const measure = async (level) => {
    expect((await visit.data()).level).toBe(level);
    await visit.pass(100);
    const ratio = await visit.page
      .locator("canvas")
      .evaluate((canvas) => canvas.width / canvas.clientWidth);
    measured[level] = { ratio, ...(await visit.get("work")) };
  };
  await measure("high");
  await visit.set({ frameTime: at(27) });
  for (const level of ["medium", "low"]) {
    await visit.page.evaluate((name) => (window.expectedLevel = name), level);
    await visit.passUntil(
      () => document.documentElement.dataset.level === window.expectedLevel,
      100,
    );
    await measure(level);
  }
  const { high, medium, low } = measured;
  expect(high.ratio).toBeCloseTo(2, 2);
  expect(medium.ratio).toBeCloseTo(1.5, 2);
  expect(low.ratio).toBeCloseTo(1.25, 2);
  // Half the traffic, and no mirror image on the road.
  expect(medium.copies).toBeGreaterThan(0);
  expect(medium.copies).toBe(high.copies);
  expect(low.copies).toBe(high.copies / 2);
  expect(medium.calls).toBe(high.calls);
  expect(low.calls).toBeLessThan(high.calls);
});

/** One flight at this speed, down or up, and quick frames before and after. */
async function flyAt(visit, framesPerSecond, to) {
  await visit.set({ frameTime: NORMAL });
  await visit.pass(3000);
  await visit.recordFromHere();
  await visit.set({ frameTime: at(framesPerSecond) });
  await visit.glideTo(to, 2.5);
  await visit.passUntil(() => control.seen.at(-1).position % 1 === 0);
  await visit.set({ frameTime: NORMAL });
  await visit.pass(1500);
  expect(fadesIn(await visit.get("seen")), "flown, not faded").toBe(0);
}

// These flights take about 2.8 seconds, so that no 3 seconds together are slow.
test("one slow flight between calm stops lowers the quality", async ({
  open,
}) => {
  const visit = await open({ size: PHONE });
  await visit.arrive();
  await visit.pass(1000);
  await flyAt(visit, 30, 2.5);
  expect((await visit.data()).level).toBe("high");
  await flyAt(visit, 27, 0);
  expect(await visit.data()).toMatchObject({ view: "3d", level: "medium" });
});

test("ten slow flights at the lowest quality keep the 3D", async ({ open }) => {
  const visit = await open({ size: PHONE });
  await visit.arrive();
  await reachLowest(visit);
  for (let flight = 0; flight < 10; flight++) {
    await flyAt(visit, 23, flight % 2 ? 0 : 2.5);
  }
  const { flights, lowestFlight } = (await visit.state()).frames;
  expect(flights).toBe(10);
  expect(lowestFlight).toBeLessThan(25);
  expect(await visit.data()).toMatchObject({ view: "3d", level: "low" });
});

test("steady 27 lower the quality, but keep the 3D", async ({ open }) => {
  const visit = await open();
  await visit.arrive();
  await visit.set({ frameTime: at(27) });
  await visit.pass(LONG);
  expect(await visit.data()).toMatchObject({ view: "3d", level: "low" });
  // It never goes back up.
  await visit.set({ frameTime: NORMAL });
  await visit.pass(LONG);
  expect(await visit.data()).toMatchObject({ view: "3d", level: "low" });
});

test("a much too slow device ends with the still version at the same place", async ({
  open,
}) => {
  const visit = await open();
  await visit.arrive();
  await visit.scrollTo(2.5);
  await visit.pass(1000);
  const before = await visit.place();
  await visit.stopControl.focus();
  await visit.set({ frameTime: at(20) });
  await visit.pass(LONG);

  expect(await visit.data()).toMatchObject({
    view: "still",
    reason: "too-slow",
  });
  expect(await visit.place()).toEqual(before);
  const levels = (await visit.get("seen")).map(({ level }) => level);
  expect([...new Set(levels)]).toEqual(["high", "medium", "low"]);
  await expect(visit.stopControl).toBeHidden();
  await expect(visit.page.locator(".scene")).toBeHidden();
  await expect(visit.page.locator(".header .action")).toBeFocused();
  await visit.expectGone();
});

test("CR-1: one fade for each change of quality, and the change is in the dark", async ({
  open,
}) => {
  const visit = await open();
  await visit.arrive();
  await visit.scrollTo(MID_FLIGHT);
  await visit.pass(2000);
  // Slow, but not too slow: two changes, then it stays.
  await visit.set({ seen: [], frameTime: at(26) });
  await visit.pass(LONG);

  const seen = await visit.get("seen");
  const changes = seen.filter(
    ({ level }, index) => index > 0 && level !== seen[index - 1].level,
  );
  expect(changes.map(({ level }) => level)).toEqual(["medium", "low"]);
  for (const { light } of changes) expect(light).toBe(0);
  expect(fadesIn(seen)).toBe(2);
  expect(seen.at(-1).light).toBe(1);
});

for (const pause of [300, 2000]) {
  test(`Q-1: one pause of ${pause} ms at the lowest quality never ends the 3D`, async ({
    open,
  }) => {
    const visit = await open();
    await visit.arrive();
    await reachLowest(visit);
    await visit.set({ frameTime: at(26) });
    await visit.pass(5000);
    await visit.set({ nextFrameTimes: [pause] });
    await visit.pass(LONG);
    expect(await visit.data()).toMatchObject({ view: "3d", level: "low" });

    // The watch is still awake.
    await visit.set({ frameTime: at(20) });
    await visit.pass(5000);
    expect(await visit.data()).toMatchObject({ reason: "too-slow" });
  });
}

test("time in a hidden tab does not count as slow", async ({ open }) => {
  const visit = await open();
  await visit.arrive();
  await visit.pass(1500);
  // So often that these times, if counted, would make a slow device.
  for (let round = 0; round < 12; round++) {
    await visit.pass(200);
    await visit.hide(true);
    await visit.pass(3000);
    await visit.hide(false);
  }
  await visit.pass(5000);
  expect(await visit.data()).toMatchObject({ view: "3d", level: "high" });
});

test("dragging the window does not count as slow", async ({ open }) => {
  const visit = await open();
  await visit.arrive();
  await visit.pass(2000);
  for (let round = 0; round < 12; round++) {
    // The work for the new size makes the frame after it 400 ms long.
    await visit.set({ nextFrameTimes: [400] });
    await visit.resize({ width: 1270 - round, height: 800 });
    await visit.pass(800);
  }
  expect((await visit.state()).frames.average).toBeGreaterThan(59);
  await visit.pass(5000);
  expect(await visit.data()).toMatchObject({ view: "3d", level: "high" });
});

test("?view=3d keeps the 3D on the Founder's computer, however slow", async ({
  open,
  address,
}) => {
  const visit = await open({
    at: address.own,
    path: "?view=3d",
    graphicsCard: null,
  });
  await visit.arrive();
  await visit.set({ frameTime: at(10) });
  await visit.pass(LONG);
  expect(await visit.data()).toMatchObject({ view: "3d", level: "high" });
});

test("the time too slow must all be at the lowest quality", async ({
  open,
}) => {
  const visit = await open();
  await visit.arrive();
  await reachLowest(visit);
  await visit.set({ frameTime: at(20) });
  await visit.pass(2500);
  expect(await visit.data()).toMatchObject({ view: "3d", level: "low" });
  await visit.pass(1500);
  expect(await visit.data()).toMatchObject({ reason: "too-slow" });
});

test("phones and tablets begin at medium quality", async ({ open }) => {
  const visit = await open({ size: PHONE, touch: true });
  await visit.arrive();
  expect(await visit.data()).toMatchObject({ level: "medium" });
});
