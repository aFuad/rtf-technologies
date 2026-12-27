/**
 * The still pictures, with made-up ones, so that a test decides itself which
 * arrive: US-05/AC-7 and AC-8, US-13/AC-4, and CR-1 to CR-3 of T-007.
 */
import { expect, stillPictures as pictures, test } from "./support/visit.js";

/** Without a graphics card the still version opens, and may still fade. */
const STILL = { graphicsCard: null };

const asked = (visit, pattern) =>
  visit.requests.filter((url) => pattern.test(url));
const shown = (visit) => visit.page.locator('.still[data-state="shown"]');
const isOf = (stop) => new RegExp(`/still/${stop}-`);

test("US-05/AC-8: pictures load when their section comes near, and change with it", async ({
  open,
}) => {
  const visit = await open({ ...STILL, before: pictures() });
  await visit.passUntil(() => document.querySelector('[data-state="shown"]'));
  await visit.pass(3000);
  await expect(shown(visit)).toHaveAttribute("src", /still\/opening-/);
  expect(asked(visit, /\/still\/(ai|design|it|contact)-/)).toEqual([]);
  // The idea shows the opening's picture: the city that it speaks of.
  for (const [id, stop] of [
    ["web", "web"],
    ["ai", "ai"],
    ["design", "design"],
    ["it", "it"],
    ["begin", "it"],
    ["idea", "opening"],
    ["contact", "contact"],
  ]) {
    await visit.scrollTo(id);
    await visit.passUntil(() => true, 1000);
    await expect(async () => {
      await visit.pass(500);
      await expect(shown(visit)).toHaveAttribute("src", isOf(stop), {
        timeout: 50,
      });
    }).toPass();
  }
  expect(asked(visit, /scene\.js/)).toEqual([]);
});

test("US-05/AC-8: while the 3D runs only the opening's picture is loaded", async ({
  open,
}) => {
  const visit = await open({ before: pictures() });
  await visit.arrive();
  for (const id of ["web", "ai", "design", "it", "contact"]) {
    await visit.scrollTo(id);
    await visit.pass(1500);
  }
  expect(
    asked(visit, /\/still\//).filter((url) => !isOf("opening").test(url)),
  ).toEqual([]);
});

test("CR-1 of T-007: a picture without a successor fades away evenly", async ({
  open,
}) => {
  const visit = await open({
    ...STILL,
    before: pictures((name) => (/^web-/.test(name) ? "fails" : "arrives")),
  });
  await visit.passUntil(() => document.querySelector('[data-state="shown"]'));
  // As if it had arrived slowly: it has faded in, which is the case of CR-1.
  await visit.page.evaluate(() => {
    document.querySelector(".picture").dataset.fade = "in";
  });
  await visit.finishTransitions();
  await visit.pass(1000);
  await visit.scrollTo("web");
  await visit.passUntil(() => document.querySelector('[data-state="leaving"]'));
  const course = await visit.page.evaluate(() => {
    const image = document.querySelector('[data-state="leaving"]');
    const [animation] = image.getAnimations();
    if (!animation) return [];
    animation.pause();
    const { duration } = animation.effect.getComputedTiming();
    return [0, 0.5, 0.99].map((part) => {
      animation.currentTime = duration * part;
      return Number(getComputedStyle(image).opacity);
    });
  });
  expect(course).toHaveLength(3);
  expect(course[0]).toBe(1);
  expect(course[1]).toBeGreaterThan(0.2);
  expect(course[1]).toBeLessThan(0.8);
  expect(course[2]).toBeLessThan(0.1);
});

test("CR-2 of T-007: a picture that never answers holds the 3D back for 3 seconds only", async ({
  open,
}) => {
  const visit = await open({
    before: async (page) => {
      await pictures(() => "hangs")(page);
      // In a browser the picture is asked for before the page has loaded. Here
      // time stands still until then, so the test asks for one itself.
      await page.addInitScript(() =>
        addEventListener("DOMContentLoaded", () => {
          const image = new Image();
          image.src = "assets/still/opening-wide.avif";
          document.body.append(image);
        }),
      );
    },
    until: "domcontentloaded",
  });
  await visit.pass(2000);
  expect(await visit.page.evaluate(() => document.readyState)).toBe(
    "interactive",
  );
  expect(asked(visit, /scene\.js/)).toEqual([]);
  await visit.pass(1500);
  await visit.arrive();
});

test("CR-3 of T-007: opened with stopped motion, the 3D is loaded only on resuming", async ({
  open,
}) => {
  const visit = await open({ path: "en.html?still", before: pictures() });
  await visit.pass(6000);
  await expect(visit.html).toHaveAttribute("data-reason", "stopped");
  expect(asked(visit, /scene\.js/)).toEqual([]);
  await visit.stopControl.click();
  await visit.arrive();
  expect(asked(visit, /scene\.js/)).toHaveLength(1);
});
