/**
 * The way through all places, and the idea in words inside the climb: US-10,
 * US-13, US-05 on the whole page.
 */
import { DESKTOP, PHONE, SMALL_PHONE, expect, test } from "./support/visit.js";

const STOPS = ["opening", "web", "ai", "design", "it", "contact"];
const WIDE = { width: 1440, height: 900 };

for (const [name, size] of [
  ["computer", DESKTOP],
  ["phone", PHONE],
]) {
  test(`US-10/AC-1 and AC-3: every place down and up, on a ${name}`, async ({
    open,
  }) => {
    const visit = await open({ size });
    await visit.arrive();
    for (const id of [...STOPS, ...STOPS.toReversed()]) {
      await visit.scrollTo(id);
      await visit.pass(1000);
      const { position, target, veil } = await visit.state();
      expect(target, id).toBe(STOPS.indexOf(id));
      expect(position, id).toBeCloseTo(target, 2);
      expect(veil, id).toBe(0);
      // US-10/AC-4: its text can be read, over the picture.
      const title = visit.page.locator(`#${id} :is(h1, .title)`);
      await expect(title).toBeInViewport({ ratio: 1 });
    }
    expect((await visit.data()).view).toBe("3d");
  });
}

for (const size of [PHONE, WIDE]) {
  test(`US-10/AC-10: at most 12.5 windows long, ${size.width} x ${size.height}`, async ({
    open,
  }) => {
    const visit = await open({ size });
    expect((await visit.data()).length).toBe("long");
    expect((await visit.place()).length).toBeLessThanOrEqual(12.5);
  });
}

for (const size of [PHONE, WIDE]) {
  test(`TS-78: the flights to AI and to the contact take 125%, ${size.width} x ${size.height}`, async ({
    open,
  }) => {
    const visit = await open({ size });
    const lengths = await visit.page.evaluate(() =>
      [".flight-1", ".flight-4"].map(
        (name) => document.querySelector(name).offsetHeight / innerHeight,
      ),
    );
    for (const length of lengths) expect(length).toBeCloseTo(1.25, 2);
  });
}

for (const [size, path] of [SMALL_PHONE, WIDE].flatMap((size) =>
  ["", "en.html", "ru.html"].map((path) => [size, path]),
)) {
  test(`US-13/AC-2: each sentence of the idea can be read in the climb, ${size.width} x ${size.height}, ${path || "az"}`, async ({
    open,
  }) => {
    const visit = await open({
      size,
      path,
      realTime: true,
      settings: { telefon: "99 999 99 99" },
    });
    await expect(visit.html).toHaveAttribute("data-view", "3d");
    const ways = await visit.page.evaluate(async () => {
      const idea = document.querySelector("#idea");
      const lines = [...idea.querySelectorAll("h2, p")];
      const seen = lines.flatMap(() => [0, 0]);
      const STEP = 16;
      const start = idea.getBoundingClientRect().top + scrollY - innerHeight;
      const end = start + innerHeight + idea.offsetHeight;
      const down = [];
      for (let y = start; y < end; y += STEP) down.push([y, 0]);
      const up = down.map(([y]) => [y, 1]).reverse();
      for (const [y, direction] of [...down, ...up]) {
        scrollTo({ top: y, behavior: "instant" });
        await new Promise((done) => requestAnimationFrame(done));
        const covers = [
          ...document.querySelectorAll(".header-logo, .languages, .action"),
        ]
          .filter((e) => getComputedStyle(e).visibility === "visible")
          .map((e) => e.getBoundingClientRect())
          .filter((r) => r.width && r.bottom > 0 && r.top < innerHeight);
        lines.forEach((line, index) => {
          const range = document.createRange();
          range.selectNodeContents(line);
          const box = range.getBoundingClientRect();
          const free = covers.every(
            (r) =>
              r.bottom <= box.top ||
              r.top >= box.bottom ||
              r.right <= box.left ||
              r.left >= box.right,
          );
          if (box.top >= 0 && box.bottom <= innerHeight && free) {
            seen[index * 2 + direction] += STEP / innerHeight;
          }
        });
      }
      return seen;
    });
    // Three texts, each down and up.
    expect(ways).toHaveLength(6);
    for (const way of ways) expect(way).toBeGreaterThanOrEqual(1 / 3);
  });
}

/** The idea in words is in the window. */
const expectIdea = (visit) =>
  expect(visit.page.locator("#idea-title")).toBeInViewport();

async function openInClimb(open, options) {
  const visit = await open({ ...options, path: "#idea" });
  await visit.arrive();
  await visit.pass(1500);
  await expectIdea(visit);
  const { position } = await visit.state();
  expect(position).toBeGreaterThan(4);
  expect(position).toBeLessThan(5);
  return visit;
}

test("US-13/AC-5: resized or turned in the climb, the idea stays", async ({
  open,
}) => {
  const visit = await openInClimb(open, { size: PHONE });
  for (const size of [{ width: 844, height: 390 }, PHONE, DESKTOP]) {
    await visit.resize(size);
    await visit.pass(1500);
    await expect(
      visit.page.locator("#idea"),
      `${size.width} x ${size.height}`,
    ).toBeInViewport({ ratio: 0.3 });
  }
});

test("US-13/AC-4 and 5: the 3D is lost in the climb, the idea stays", async ({
  open,
}) => {
  const visit = await openInClimb(open);
  const before = await visit.place();
  await visit.lose3d();
  await visit.pass(2000);
  expect((await visit.data()).view).toBe("still");
  expect(await visit.place()).toEqual(before);
  await expectIdea(visit);
  await visit.expectGone();
});

test("stopped in the climb nothing moves, and resuming goes on there", async ({
  open,
}) => {
  const visit = await openInClimb(open);
  const before = await visit.place();
  await visit.stopControl.click();
  await visit.pass(1000);
  const pictures = await visit.get("pictures");
  await visit.pass(1000);
  expect(await visit.get("pictures")).toBe(pictures);
  expect(await visit.place()).toEqual(before);
  await expectIdea(visit);
  await visit.stopControl.click();
  await visit.arrive();
  await visit.pass(1000);
  expect((await visit.state()).position).toBeGreaterThan(4);
  expect(await visit.place()).toEqual(before);
});

test("US-05/AC-7: the still version has the same text in the same order", async ({
  open,
}) => {
  const texts = [];
  for (const reducedMotion of [false, true]) {
    const visit = await open({ reducedMotion });
    if (!reducedMotion) await visit.arrive();
    expect((await visit.data()).view).toBe(reducedMotion ? "still" : "3d");
    if (reducedMotion) await expect(visit.stopControl).toBeHidden();
    texts.push(
      await visit.page
        .locator("main :is(h1, h2, h3, p, li, dt, dd, a)")
        .allTextContents(),
    );
  }
  expect(texts[1]).toEqual(texts[0]);
});

for (const size of [
  { width: 640, height: 360 },
  { width: 640, height: 340 },
]) {
  for (const path of ["", "ru.html"]) {
    test(`I-65: still, the opening's link can be pressed, ${size.width} x ${size.height}, ${path || "az"}`, async ({
      open,
    }) => {
      const visit = await open({ size, path, reducedMotion: true });
      // A click fails if anything lies over the link, also if it is invisible.
      await visit.page.locator(".more").click({ timeout: 3000 });
      await expect(visit.page.locator("#web-title")).toBeInViewport();
    });
  }
}

for (const [name, upright, sideways] of [
  ["phone", PHONE, { width: 844, height: 390 }],
  ["tablet", { width: 820, height: 1180 }, { width: 1180, height: 820 }],
]) {
  test(`US-10/AC-5: a ${name} turned at any section keeps its text in view`, async ({
    open,
  }) => {
    const visit = await open({ size: upright });
    await visit.arrive();
    for (const id of [...STOPS.slice(0, 5), "begin", "contact"]) {
      await visit.scrollTo(id);
      await visit.pass(1500);
      for (const size of [sideways, upright]) {
        await visit.resize(size);
        await visit.pass(1500);
        expect(await visit.section(), id).toBe(id);
        const lines = await visit.page
          .locator(`#${id} .text`)
          .evaluate((text) => {
            const range = document.createRange();
            range.selectNodeContents(text);
            return [...range.getClientRects()].filter(
              ({ top, bottom }) => top >= 0 && bottom <= innerHeight,
            ).length;
          });
        expect(lines, `${id} at ${size.width}`).toBeGreaterThan(0);
        const { position, target, veil } = await visit.state();
        expect(position).toBeCloseTo(target, 2);
        expect(veil).toBe(0);
      }
    }
  });
}

test("I-92: a phone turned while a section comes in keeps its text in view", async ({
  open,
}) => {
  const sideways = { width: 844, height: 390 };
  /** Whole lines of the section in the window. */
  const linesOf = (visit, id) =>
    visit.page.locator(`#${id} .text`).evaluate((text) => {
      const range = document.createRange();
      range.selectNodeContents(text);
      return [...range.getClientRects()].filter(
        ({ top, bottom }) => top >= 0 && bottom <= innerHeight,
      ).length;
    });
  let checked = 0;
  for (const [from, to] of [
    [PHONE, sideways],
    [sideways, PHONE],
  ]) {
    const visit = await open({ size: from });
    await visit.arrive();
    for (const id of ["web", "ai", "design", "it", "contact"]) {
      for (const before of [0.45, 0.2]) {
        await visit.scrollTo(id);
        const { scrolled } = await visit.place();
        await visit.scrollTo(scrolled - before);
        await visit.pass(1500);
        if ((await linesOf(visit, id)) === 0) continue;
        checked++;
        await visit.resize(to);
        await visit.pass(1500);
        expect(await linesOf(visit, id), `${id}, ${before}`).toBeGreaterThan(0);
        await visit.resize(from);
        await visit.pass(1500);
      }
    }
  }
  expect(checked).toBeGreaterThan(5);
});

test("TS-04: the action leads to the contact also during a fade", async ({
  open,
}) => {
  const visit = await open();
  await visit.arrive();
  await visit.scrollTo("design");
  await visit.passUntil(() => control.seen.at(-1).light < 0.7);
  await visit.page.locator(".header .action").click();
  await visit.pass(1500);
  await expect(visit.page.locator("#contact-title")).toBeFocused();
  expect(await visit.state()).toMatchObject({ position: 5, veil: 0 });
});
