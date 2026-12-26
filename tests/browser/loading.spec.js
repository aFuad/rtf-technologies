/**
 * The 3D arrives, comes too late, fails or is not wanted: US-05, NFR-04, TS-25,
 * TS-31, TS-33. The page's length and place never change under a reader.
 */
import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { DESKTOP, PHONE, expect, heldScene, test } from "./support/visit.js";

const sectionInAddress = () => location.hash;

/** The trial's still version: the outline behind the opening, nothing else. */
async function expectStill(visit, reason) {
  expect(await visit.data()).toMatchObject({ view: "still", reason });
  await expect(visit.page.locator(".scene")).toBeHidden();
  await expect(visit.stopControl).toBeHidden();
}

for (const [name, size] of [
  ["computer", DESKTOP],
  ["phone", PHONE],
]) {
  test(`nothing moves when the 3D arrives, on a ${name}`, async ({ open }) => {
    const scene = heldScene();
    const visit = await open({ size, before: scene.hold });
    await visit.scrollTo(1);
    await visit.pass(100);
    const before = await visit.place();
    expect(before.length).toBeGreaterThan(4.4);
    expect((await visit.data()).view).toBe("still");
    scene.release();
    await visit.arrive();
    await visit.pass(1000);
    expect(await visit.place()).toEqual(before);
    expect(await visit.get("layoutShift")).toBeLessThan(0.1);
  });
}

test("opened at a section, the 3D begins there", async ({ open }) => {
  const visit = await open({ path: "#web" });
  await visit.arrive();
  await visit.pass(1000);
  const shown = (await visit.get("seen")).filter((frame) => frame.shown);
  for (const { position, light } of shown) {
    expect(position).toBe(1);
    expect(light).toBe(1);
  }
  await expect(visit.page.locator("#web-title")).toBeFocused();
});

for (const stopped of [false, true]) {
  test(`reloaded at the web place${stopped ? " after a stop" : ""}, the 3D begins there and moves`, async ({
    open,
  }) => {
    const visit = await open();
    await visit.arrive();
    await visit.scrollTo("web");
    await visit.pass(1500);
    if (stopped) await visit.stopControl.click();
    const before = await visit.place();
    await visit.page.reload();
    await visit.arrive();
    await visit.pass(1000);
    expect(await visit.place()).toEqual(before);
    for (const frame of await visit.get("seen")) {
      if (frame.shown) expect(frame).toMatchObject({ position: 1, light: 1 });
    }
    const { time } = await visit.state();
    await visit.pass(500);
    expect((await visit.state()).time).toBeGreaterThan(time);
  });
}

test("after 9 seconds the 3D may still come", async ({ open }) => {
  const scene = heldScene();
  const visit = await open({ before: scene.hold });
  await visit.pass(9000);
  scene.release();
  // In tiny steps, because only a second of its time is left.
  await visit.passUntil(
    () => document.documentElement.dataset.view === "3d",
    2,
  );
});

test("without scene.js the page stays as it is", async ({ open }) => {
  const visit = await open({
    before: (page) => page.route("**/scene.js", (route) => route.abort()),
  });
  const { length } = await visit.place();
  await visit.passUntil(() => document.documentElement.dataset.reason);
  await expectStill(visit, "load-failed");
  await expect(visit.page.locator(".outline")).toHaveCSS("opacity", "1");
  expect((await visit.place()).length).toBe(length);
  // Plain ground behind the web place.
  await visit.scrollTo("web");
  await visit.pass(100);
  await visit.finishTransitions();
  await expect(visit.page.locator(".outline")).toHaveCSS("opacity", "0");
});

test("half of scene.js is as good as none", async ({ open, site }) => {
  const script = await readFile(join(site, "assets/scene.js"), "utf8");
  const visit = await open({
    before: (page) =>
      page.route("**/scene.js", (route) =>
        route.fulfill({
          contentType: "text/javascript",
          body: script.slice(0, script.length / 2),
        }),
      ),
  });
  await visit.passUntil(() => document.documentElement.dataset.reason);
  await expectStill(visit, "load-failed");
  // The browser itself reports the broken file; no visitor sees that.
  expect(visit.errors.splice(0)).toHaveLength(1);
});

test("after 10 seconds the 3D is dropped, also if it still comes", async ({
  open,
}) => {
  const scene = heldScene();
  const visit = await open({ before: scene.hold });
  await visit.pass(9500);
  expect(await visit.data()).not.toHaveProperty("reason");
  await visit.pass(600);
  await expectStill(visit, "timeout");

  scene.release();
  await visit.passUntil(() => window.RTFScene);
  await visit.pass(5000);
  await expectStill(visit, "timeout");
  expect(await visit.get("pictures")).toBe(0);
});

test.describe("CR-1 of T-001: loading time counts only while the page is visible", () => {
  test("hidden in the middle of loading", async ({ open }) => {
    const scene = heldScene();
    const visit = await open({ before: scene.hold });
    await visit.pass(5000);
    await visit.hide(true);
    await visit.pass(60_000);
    expect(await visit.data()).not.toHaveProperty("reason");
    await visit.hide(false);
    // Five of the ten seconds are left.
    await visit.pass(4500);
    expect(await visit.data()).not.toHaveProperty("reason");
    await visit.pass(600);
    await expectStill(visit, "timeout");
  });

  test("hidden from the beginning", async ({ open }) => {
    const scene = heldScene();
    const visit = await open({
      before: async (page) => {
        await scene.hold(page);
        await page.addInitScript(() => control.hide(true));
      },
    });
    await visit.pass(60_000);
    expect(await visit.data()).not.toHaveProperty("reason");
    await visit.hide(false);
    await visit.pass(9900);
    expect(await visit.data()).not.toHaveProperty("reason");
    await visit.pass(200);
    await expectStill(visit, "timeout");
  });

  test("hidden after resuming", async ({ open }) => {
    const scene = heldScene();
    const visit = await open({ before: scene.hold });
    await visit.pass(100);
    await visit.stopControl.click();
    await visit.pass(30_000);
    await visit.stopControl.click();
    await visit.hide(true);
    await visit.pass(30_000);
    expect(await visit.data()).not.toHaveProperty("reason");
    await visit.hide(false);
    await visit.pass(9900);
    expect(await visit.data()).not.toHaveProperty("reason");
    await visit.pass(200);
    await expectStill(visit, "timeout");
  });
});

for (const place of ["opening", "web"]) {
  test(`the 3D is lost at ${place}: place kept, focus on the action`, async ({
    open,
  }) => {
    const visit = await open();
    await visit.arrive();
    await visit.scrollTo(place);
    await visit.pass(1500);
    await visit.finishTransitions();
    const before = await visit.place();
    await visit.stopControl.focus();
    await visit.lose3d();
    await expectStill(visit, "context-lost");
    expect(await visit.place()).toEqual(before);

    const action = visit.page.locator(
      place === "opening" ? ".opening .action" : ".header .action",
    );
    await expect(action).toBeFocused();
    // The key press was meant for the control that has just gone (US-05/AC-10).
    await visit.page.keyboard.press("Enter");
    await visit.pass(400);
    await visit.page.keyboard.press("Enter");
    expect(await visit.page.evaluate(sectionInAddress)).toBe("");
    await visit.pass(200);
    await visit.page.keyboard.press("Enter");
    expect(await visit.page.evaluate(sectionInAddress)).toBe("#contact");
  });
}

test("after the 3D is lost, the next Tab goes on from the action", async ({
  open,
}) => {
  const visit = await open();
  await visit.arrive();
  await visit.stopControl.focus();
  await visit.lose3d();
  await visit.page.keyboard.press("Tab");
  await expect(
    visit.page.getByRole("link", { name: "Xidmətlər" }),
  ).toBeFocused();
});

for (const [name, stopped] of [
  ["in the middle of the flight", false],
  ["while it is stopped", true],
]) {
  test(`the 3D is lost ${name}: still version, place kept`, async ({
    open,
  }) => {
    const visit = await open();
    await visit.arrive();
    await visit.scrollTo(1);
    await visit.pass(120);
    const { position, target } = await visit.state();
    expect(position, "still flying").toBeLessThan(target - 0.02);
    if (stopped) await visit.stopControl.click();
    const before = await visit.place();
    await visit.lose3d();
    await expectStill(visit, "context-lost");
    expect(await visit.place()).toEqual(before);
    await visit.expectGone();
  });
}

test("reduced motion turned on during the flight ends the 3D at once", async ({
  open,
}) => {
  const visit = await open();
  await visit.arrive();
  await visit.scrollTo(1.2);
  await visit.pass(200);
  const before = await visit.place();
  await visit.stopControl.focus();
  await visit.page.emulateMedia({ reducedMotion: "reduce" });
  await expect(visit.html).toHaveAttribute("data-reason", "reduced-motion");
  await expectStill(visit, "reduced-motion");
  expect(await visit.place()).toEqual(before);
  await expect(visit.page.locator(".action:focus")).toBeInViewport();
  await visit.expectGone();
});

test.describe("the 3D is not tried at all", () => {
  for (const [name, options, reason] of [
    ["reduced motion", { reducedMotion: true }, "reduced-motion"],
    ["software rendering", { graphicsCard: null }, "software"],
    [
      "software rendering, also with ?view=3d at a visitor's address",
      { graphicsCard: null, path: "?view=3d" },
      "software",
    ],
    [
      "no WebGL",
      {
        before: (page) =>
          page.addInitScript(() => {
            HTMLCanvasElement.prototype.getContext = () => null;
          }),
      },
      "no-webgl",
    ],
  ]) {
    test(name, async ({ open }) => {
      const visit = await open({ ...options, size: PHONE });
      await visit.pass(12_000);
      await expectStill(visit, reason);
      await expect(visit.page.locator(".outline")).toBeVisible();
      // The short page: every section, without flights.
      expect((await visit.data()).length).toBeUndefined();
      expect((await visit.place()).length).toBeLessThan(8);
      expect(visit.requests.filter((url) => /scene\.js/.test(url))).toEqual([]);
    });
  }
});

test("with reduced motion no transition lasts longer than 0", async ({
  open,
}) => {
  const visit = await open({ reducedMotion: true });
  const moving = await visit.page.evaluate(
    () =>
      [...document.querySelectorAll("body *")]
        .flatMap((element) =>
          [undefined, "::before", "::after"].map((part) =>
            getComputedStyle(element, part),
          ),
        )
        .filter(
          ({ transitionDuration, animationName }) =>
            animationName !== "none" ||
            transitionDuration.split(", ").some((time) => parseFloat(time) > 0),
        ).length,
  );
  expect(moving).toBe(0);
  const smooth = await visit.page.evaluate(
    () => getComputedStyle(document.documentElement).scrollBehavior,
  );
  expect(smooth).toBe("auto");
});
