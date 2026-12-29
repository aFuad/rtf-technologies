/** US-01/AC-5: at every scroll position exactly one action can be read. */
import { LOW, expect, test } from "./support/visit.js";

/**
 * Runs in the page, once the actions' short change is over.
 * @returns {{ readable: number, visible: number }} `readable`: the whole label
 *   can be read and pressed. `visible`: a part of the label is on the screen
 */
function countActions() {
  for (const animation of document.getAnimations()) animation.finish();
  const row = document.querySelector(".header-row").getBoundingClientRect();
  const fade = parseFloat(
    getComputedStyle(document.documentElement).getPropertyValue(
      "--header-fade",
    ),
  );
  let readable = 0;
  let visible = 0;
  for (const action of document.querySelectorAll(".action")) {
    const label = document.createRange();
    label.selectNodeContents(action);
    const { left, right, top, bottom, width } = label.getBoundingClientRect();
    const { visibility, opacity } = getComputedStyle(action);
    if (!width || visibility !== "visible" || opacity === "0") continue;
    const highest = action.closest(".header") ? 0 : row.bottom;
    if (bottom <= highest || top >= innerHeight) continue;
    visible++;
    const whole =
      opacity === "1" &&
      left >= 0 &&
      right <= innerWidth &&
      top >= (highest && highest + fade) &&
      bottom <= innerHeight;
    // Nothing lies over it, in its corners or its middle.
    const free = [
      [left + 1, top + 1],
      [right - 1, bottom - 1],
      [(left + right) / 2, (top + bottom) / 2],
    ].every(([x, y]) => action.contains(document.elementFromPoint(x, y)));
    if (whole && free) readable++;
  }
  return { readable, visible };
}
const withCount = (page) =>
  page.addInitScript(`window.countActions = ${countActions}`);

/**
 * Runs in the page: scrolls through it and returns every place without exactly
 * one readable action, or with more visible ones than allowed.
 */
async function wrongPlaces(mostVisible) {
  const header = document.querySelector(".header-row");
  const opening = document.querySelector(".opening .action");
  const end = document.documentElement.scrollHeight - innerHeight;
  // Where the opening's action meets the header, every pixel counts.
  const meeting = opening.getClientRects().length
    ? opening.getBoundingClientRect().top + scrollY - header.offsetHeight
    : -Infinity;
  const wrong = [];
  let checked = 0;
  for (let y = 0; y <= end;) {
    const heard = new Promise((done) =>
      addEventListener("scroll", done, { once: true }),
    );
    const before = scrollY;
    scrollTo({ top: y, behavior: "instant" });
    if (scrollY !== before) await heard;
    // The page answers in its next frame.
    await new Promise((done) => requestAnimationFrame(done));
    const { readable, visible } = countActions();
    checked++;
    if (readable !== 1 || visible > mostVisible) {
      wrong.push({ y, readable, visible });
    }
    if (y === end) break;
    const near = Math.abs(y - meeting) < 100;
    y = Math.min(end, y + (near ? 1 : 40));
  }
  return { wrong, checked };
}

for (const [width, height] of [
  // Desktop and low windows: the action moves into the header.
  [1920, 950],
  [1366, 768],
  [1280, 720],
  [1024, 768],
  [800, 800],
  [700, 600],
  [844, 390],
  [640, 360],
  [600, 490],
  // Phones: it stays in the bar.
  [768, 1024],
  [390, 844],
  [360, 640],
  [320, 520],
  [320, 256],
]) {
  test(`${width} x ${height}`, async ({ open }) => {
    const visit = await open({
      size: { width, height },
      realTime: true,
      before: withCount,
    });
    // The page scrolls frame by frame, but no frame has to be waited for.
    await visit.set({ frameTime: 0 });
    const { wrong, checked } = await visit.page.evaluate(wrongPlaces, 1);
    expect(wrong).toEqual([]);
    expect(checked).toBeGreaterThan(20);
  });
}

for (const [width, height] of [
  [1366, 768],
  [1920, 950],
]) {
  test(`with the wheel at ${width} x ${height}`, async ({ open }) => {
    const visit = await open({ size: { width, height }, before: withCount });
    await visit.page.mouse.move(600, 300);
    for (const step of [...Array(14).fill(100), ...Array(14).fill(-100)]) {
      const before = await visit.page.evaluate(() => scrollY);
      await visit.page.mouse.wheel(0, step);
      await expect
        .poll(async () => {
          // The page follows the wheel in less than half a second.
          await visit.pass(500);
          return visit.page.evaluate(() => scrollY);
        })
        .toBe(Math.max(0, before + step));
      // The browser tells the page of its last step a moment later.
      await expect
        .poll(async () => {
          await visit.pass(50);
          return visit.page.evaluate(() => countActions());
        })
        .toEqual({ readable: 1, visible: 1 });
    }
  });
}

test("with the focus on the opening's action, which stays focused", async ({
  open,
}) => {
  const visit = await open({ realTime: true, before: withCount });
  await visit.set({ frameTime: 0 });
  const action = visit.page.locator(".opening .action");
  await action.focus();
  // Half under the header, it may stand beside the header's own.
  const { wrong } = await visit.page.evaluate(wrongPlaces, 2);
  expect(wrong).toEqual([]);
  await expect(action).toBeFocused();
});

test("the last contact line can be scrolled clear of the bar", async ({
  open,
}) => {
  for (const size of [{ width: 320, height: 256 }, LOW]) {
    const visit = await open({ size });
    await visit.scrollTo(100);
    const last = await visit.page.locator(".contact dd").last().boundingBox();
    const bar = await visit.page.locator(".bar").boundingBox();
    expect(last.y + last.height).toBeLessThanOrEqual(bar?.y ?? size.height);
  }
});

test("the action leads to the contact section, and the focus with it", async ({
  open,
}) => {
  const visit = await open();
  await visit.arrive();
  // Also in the middle of a flight.
  await visit.scrollTo(1.2);
  await visit.pass(50);
  await visit.finishTransitions();
  await visit.page.getByRole("link", { name: "Əlaqə" }).click();
  await visit.pass(10);
  await expect(visit.page.locator("#contact-title")).toBeFocused();
  expect(await visit.section()).toBe("contact");
  // Without a number nothing speaks of calling (US-01/AC-4).
  await expect(visit.page.locator('a[href^="tel:"]')).toHaveCount(0);
});

test("CR-3 of T-001: Ctrl and a click leave the focus where it is", async ({
  open,
}) => {
  // An address with a section: the focus could go there by mistake.
  const visit = await open({ path: "#web" });
  await visit.scrollTo(0);
  const link = visit.page.getByRole("link", { name: "Xidmətlər" });
  const opened = visit.page.context().waitForEvent("page");
  await link.click({ modifiers: ["ControlOrMeta"] });
  await (await opened).close();
  await visit.pass(100);
  await expect(link).toBeFocused();
  expect((await visit.place()).scrolled).toBe(0);
});
