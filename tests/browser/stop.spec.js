/** The stop control and the frozen picture: US-04/AC-5, TS-23, TS-23a. */
import {
  DESKTOP,
  LOW,
  PHONE,
  expect,
  fadesIn,
  heldScene,
  stillPictures,
  test,
} from "./support/visit.js";

const STOP = "Hərəkəti dayandır";
const RESUME = "Hərəkəti davam etdir";

for (const [name, size, touch] of [
  ["computer", DESKTOP, false],
  ["phone", PHONE, true],
]) {
  test(`stopped without still pictures, the last one stays wherever one scrolls, on a ${name}`, async ({
    open,
  }) => {
    const visit = await open({
      size,
      touch,
      before: stillPictures(() => "fails"),
    });
    await visit.arrive();
    // At rest the city moves by itself; otherwise there is nothing to stop.
    await visit.pass(2000);
    const early = await visit.state();
    await visit.pass(1000);
    expect((await visit.state()).time - early.time).toBeCloseTo(1, 1);

    await visit.scrollTo(1.2);
    await visit.pass(200);
    expect((await visit.state()).dimmed, "down in a flight").toBeGreaterThan(0);
    await visit.stopControl.click();
    // motion.md, section 3: the frozen picture is never dim.
    expect((await visit.state()).dimmed).toBe(0);
    await expect(visit.stopControl).toHaveAccessibleName(RESUME);
    expect(await visit.data()).toMatchObject({
      view: "still",
      reason: "stopped",
    });

    const pictures = await visit.get("pictures");
    const { position, time } = await visit.state();
    for (const windows of [2.5, 4, 0, 1.2]) {
      await visit.scrollTo(windows);
      await visit.pass(1000);
    }
    expect(await visit.get("pictures")).toBe(pictures);
    expect(await visit.state()).toMatchObject({ position, time });
    await expect(visit.page.locator(".scene")).toBeVisible();

    // Resuming shows the city at the place where the page is now.
    // It fades across, and never flies there while nobody scrolls.
    await visit.scrollTo("web");
    await visit.recordFromHere();
    await visit.stopControl.click();
    await expect(visit.stopControl).toHaveAccessibleName(STOP);
    await visit.pass(1500);
    const seen = await visit.get("seen");
    expect(fadesIn(seen)).toBe(1);
    expect(new Set(seen.map((frame) => frame.position))).toEqual(
      new Set([position, 1]),
    );
    expect(await visit.data()).toMatchObject({ view: "3d" });
    expect(await visit.state()).toMatchObject({ position: 1, veil: 0 });
    const resumed = (await visit.state()).time;
    expect(resumed).toBeGreaterThan(time);
    await visit.pass(1000);
    expect((await visit.state()).time - resumed).toBeCloseTo(1, 1);
  });
}

test("a stop during a fade never leaves the picture dark", async ({ open }) => {
  const visit = await open();
  await visit.arrive();
  for (const [target, position, phase] of [
    ["web", 1, () => control.seen.at(-1).light < 0.7],
    ["opening", 0, () => control.seen.at(-1).light === 0],
    [
      "web",
      1,
      () => {
        const [before, now] = control.seen.slice(-2);
        return now.light > before.light && now.light < 1;
      },
    ],
  ]) {
    await visit.pass(1500);
    await visit.scrollTo(target);
    await visit.passUntil(phase);
    const pictures = await visit.get("pictures");
    await visit.stopControl.click();

    await expect(visit.page.locator("canvas")).toHaveCSS("opacity", "1");
    // Position, and in the same moment the lights (motion.md, section 3).
    expect(await visit.state()).toMatchObject({
      position,
      veil: 0,
      dimmed: 0,
    });
    const frozen = await visit.get("pictures");
    expect(frozen).toBeGreaterThan(pictures);
    expect(frozen).toBeLessThanOrEqual(pictures + 2);
    await visit.pass(1000);
    expect(await visit.get("pictures"), "and never again").toBe(frozen);
    await visit.stopControl.click();
  }
});

for (const [presses, view] of [
  [10, "3d"],
  [11, "still"],
]) {
  test(`after ${presses} quick presses the last one counts`, async ({
    open,
  }) => {
    const visit = await open();
    await visit.arrive();
    await visit.stopControl.focus();
    for (let press = 0; press < presses; press++) {
      await visit.page.keyboard.press(press % 2 ? "Space" : "Enter");
      await visit.pass(30);
    }
    await visit.pass(500);
    await expect(visit.stopControl).toBeFocused();
    await expect(visit.stopControl).toHaveAccessibleName(
      view === "3d" ? STOP : RESUME,
    );
    expect((await visit.data()).view).toBe(view);
    const pictures = await visit.get("pictures");
    await visit.pass(500);
    const drawn = (await visit.get("pictures")) - pictures;
    if (view === "3d") expect(drawn).toBeGreaterThan(20);
    else expect(drawn).toBe(0);
  });
}

test("T-010 Q-1: a held Enter is one press", async ({ open }) => {
  const visit = await open();
  await visit.arrive();
  await visit.stopControl.focus();
  const { keyboard } = visit.page;
  // The first `down` presses; each further one is a repeat. An even number of
  // presses would leave the 3D running.
  for (let repeat = 0; repeat < 10; repeat++) {
    await keyboard.down("Enter");
    await visit.pass(repeat === 0 ? 500 : 30);
  }
  await visit.pass(1000);
  await expect(visit.stopControl).toHaveAccessibleName(RESUME);
  expect((await visit.data()).view).toBe("still");
  await keyboard.up("Enter");
  await visit.pass(1000);
  await expect(visit.stopControl).toHaveAccessibleName(RESUME);
  // Let go, the next press counts again.
  await keyboard.press("Enter");
  await expect(visit.stopControl).toHaveAccessibleName(STOP);
});

test("T-010 Q-1: a stop lasts at least half a second", async ({ open }) => {
  const visit = await open();
  await visit.arrive();
  await visit.stopControl.click();
  const pictures = await visit.get("pictures");
  await visit.pass(100);
  await visit.stopControl.click();
  await visit.pass(350);
  // The control says what the picture does.
  await expect(visit.stopControl).toHaveAccessibleName(RESUME);
  expect(await visit.get("pictures")).toBe(pictures);
  await visit.pass(100);
  await expect(visit.stopControl).toHaveAccessibleName(STOP);
  await visit.arrive();
  await visit.pass(500);
  expect(await visit.get("pictures")).toBeGreaterThan(pictures);
});

test("stopped while the 3D loads, nothing appears before resuming", async ({
  open,
}) => {
  const scene = heldScene();
  const visit = await open({ before: scene.hold });
  await visit.pass(100);
  await visit.stopControl.click();
  scene.release();
  await visit.passUntil(() => window.RTFScene);
  // Also longer than the limit for loading.
  await visit.pass(15_000);
  expect(await visit.data()).toMatchObject({
    view: "still",
    reason: "stopped",
  });
  await expect(visit.page.locator(".scene")).toBeHidden();
  await expect(visit.page.locator(".outline")).toBeVisible();

  await visit.stopControl.click();
  await visit.arrive();
  await expect(visit.page.locator(".scene")).toBeVisible();
});

test("CR-2: stopped before the 3D was shown, it comes without a blink", async ({
  open,
}) => {
  const visit = await open();
  // Too slow to count as ready at once, so that there is time to stop.
  await visit.set({ frameTime: 60 });
  await visit.passUntil(() => control.seen.length >= 3);
  await visit.stopControl.click();
  expect((await visit.get("seen")).at(-1).shown).toBe(false);
  await visit.scrollTo("web");
  await visit.stopControl.click();
  await visit.arrive();
  await visit.pass(2000);

  const shown = (await visit.get("seen")).filter((frame) => frame.shown);
  expect(shown.length).toBeGreaterThan(20);
  for (const { light, position } of shown) {
    expect(light).toBe(1);
    expect(position).toBe(1);
  }
});

test("turned while stopped, the same moment is drawn once in the new size", async ({
  open,
}) => {
  const visit = await open({ size: PHONE, touch: true });
  await visit.arrive();
  await visit.scrollTo("web");
  await visit.pass(2000);
  await visit.stopControl.click();
  const { position, time } = await visit.state();
  const pictures = await visit.get("pictures");

  await visit.resize(LOW);
  await visit.pass(1000);
  expect(await visit.get("pictures")).toBe(pictures + 1);
  expect(await visit.state()).toMatchObject({ position, time, veil: 0 });
  const canvas = await visit.page.locator("canvas").evaluate((element) => ({
    shape: element.width / element.height,
    size: [element.clientWidth, element.clientHeight],
  }));
  expect(canvas.size).toEqual([LOW.width, LOW.height]);
  expect(canvas.shape).toBeCloseTo(LOW.width / LOW.height, 2);

  await visit.stopControl.click();
  await visit.pass(1500);
  expect(await visit.data()).toMatchObject({ view: "3d", kind: "low" });
});

for (const [name, size] of [
  ["computer", DESKTOP],
  ["phone", PHONE],
]) {
  test(`stopped, the nearest stop's still picture takes over, on a ${name}`, async ({
    open,
  }) => {
    const visit = await open({ size, before: stillPictures() });
    await visit.arrive();
    await visit.scrollTo(1.2);
    await visit.pass(200);
    await visit.stopControl.click();
    const pictures = await visit.get("pictures");
    const shown = visit.page.locator('.still[data-state="shown"]');
    // The idea is shorter than a window: the visitor is in it when it stands
    // in the middle.
    const idea = await visit.page.evaluate(() => {
      const box = document.querySelector("#idea").getBoundingClientRect();
      return ((box.top + box.bottom) / 2 + scrollY) / innerHeight - 0.5;
    });
    for (const id of ["web", "design", "idea", "contact", "opening"]) {
      await visit.scrollTo(id === "idea" ? idea : id);
      const stop = id === "idea" ? "opening" : id;
      await expect(async () => {
        await visit.pass(500);
        await expect(shown).toHaveAttribute(
          "src",
          new RegExp(`/still/${stop}-`),
          { timeout: 50 },
        );
      }).toPass();
      await visit.finishTransitions();
      await expect(shown).toBeVisible();
      await expect(visit.page.locator(".scene")).toBeHidden();
    }
    expect(await visit.get("pictures"), "nothing drawn").toBe(pictures);
    // Resuming brings the 3D back, at the place where the page is now.
    await visit.stopControl.click();
    await visit.arrive();
    await visit.pass(1500);
    expect(await visit.state()).toMatchObject({ position: 0, veil: 0 });
    await expect(visit.page.locator(".scene")).toBeVisible();
  });
}

test("turned while stopped, the still picture of the new shape takes over", async ({
  open,
}) => {
  const visit = await open({ size: PHONE, before: stillPictures() });
  await visit.arrive();
  await visit.scrollTo("design");
  await visit.pass(2000);
  await visit.stopControl.click();
  const shown = visit.page.locator('.still[data-state="shown"]');
  for (const [size, file] of [
    [PHONE, /still\/design-tall/],
    [LOW, /still\/design-wide/],
  ]) {
    if (size !== PHONE) await visit.resize(size);
    await expect(async () => {
      await visit.pass(200);
      await expect(shown).toHaveAttribute("src", file, { timeout: 50 });
    }).toPass();
    await visit.finishTransitions();
    await expect(shown).toBeVisible();
    expect(await visit.section()).toBe("design");
    expect((await visit.data()).reason).toBe("stopped");
  }
});
