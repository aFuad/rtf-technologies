/** The page itself: layout, keyboard, accessibility, privacy. */
import AxeBuilder from "@axe-core/playwright";
import { DESKTOP, PHONE, expect, test } from "./support/visit.js";

test.describe("US-01/AC-1: name, offer and action are in the first window", () => {
  for (const [width, height] of [
    [360, 640],
    [320, 520],
    [320, 256],
    [640, 360],
    [1440, 900],
  ]) {
    test(`${width} x ${height}`, async ({ open }) => {
      const visit = await open({ size: { width, height } });
      const boxes = [];
      for (const part of [
        visit.page.locator(".header svg"),
        visit.page.getByRole("heading", { level: 1 }),
        visit.page.getByRole("link", { name: "Əlaqə" }),
      ]) {
        await expect(part).toBeInViewport({ ratio: 1 });
        boxes.push(await part.boundingBox());
      }
      const [logo, offer, action] = boxes;
      expect(logo.y + logo.height).toBeLessThanOrEqual(offer.y);
      expect(offer.y + offer.height).toBeLessThanOrEqual(action.y);
    });
  }
});

test.describe("window kinds and sideways scrolling, TS-49 and NFR-07", () => {
  for (const [width, height, kind, nearlySquare] of [
    [320, 256, "very-low", false],
    [320, 520, "short", false],
    [568, 320, "short", false],
    [390, 844, "phone", false],
    [768, 1024, "phone", false],
    [600, 490, "low", true],
    [844, 390, "low", false],
    [1024, 768, "desktop", true],
    [1920, 1080, "desktop", false],
  ]) {
    test(`${width} x ${height}`, async ({ open }) => {
      const visit = await open({
        size: { width, height },
        before: (page) =>
          // The kind must be known before the first paint.
          page.addInitScript(() =>
            document.addEventListener("DOMContentLoaded", () => {
              window.kindAtFirst = document.documentElement.dataset.kind;
            }),
          ),
      });
      const data = await visit.data();
      expect(data.kind).toBe(kind);
      expect("nearlySquare" in data).toBe(nearlySquare);
      const { first, wide } = await visit.page.evaluate(() => ({
        first: window.kindAtFirst,
        wide: document.documentElement.scrollWidth,
      }));
      expect(first).toBe(kind);
      expect(wide).toBe(width);
    });
  }
});

test("V-1: text sizes change at 900 px of width", async ({ open }) => {
  const visit = await open({ size: { width: 900, height: 700 } });
  const sizes = () =>
    visit.page.evaluate(() =>
      ["html", "#web p", "#web-title"].map((name) =>
        parseFloat(getComputedStyle(document.querySelector(name)).fontSize),
      ),
    );
  // The browser's own size, body 18 and a title of at least 28 px.
  expect(await sizes()).toEqual([16, 18, 28]);
  await visit.resize({ width: 899, height: 700 });
  expect(await sizes()).toEqual([16, 16, 23]);
});

for (const [name, size] of [
  ["computer", DESKTOP],
  ["phone", PHONE],
]) {
  test(`V-3: the first Tabs do not move the page, on a ${name}`, async ({
    open,
  }) => {
    const visit = await open({ size });
    const names = [];
    for (let press = 0; press < 4; press++) {
      await visit.page.keyboard.press("Tab");
      await visit.pass(50);
      names.push(
        await visit.page.evaluate(() =>
          document.activeElement.textContent.trim().replace(/\s*↓$/, ""),
        ),
      );
      expect((await visit.place()).scrolled).toBe(0);
      const focused = visit.page.locator(":focus");
      await expect(focused).toBeInViewport({ ratio: 1 });
      // design-system.md: a white ring of 3 px at every control.
      await expect(focused).toHaveCSS("outline-width", "3px");
      await expect(focused).toHaveCSS("outline-style", "solid");
      await expect(focused).toHaveCSS("outline-color", "rgb(255, 255, 255)");
    }
    expect(names).toEqual([
      "Məzmuna keç",
      "Əlaqə",
      "Xidmətlər",
      "Hərəkəti dayandır",
    ]);
  });
}

test("V-2: the bar's fade does not cover the action's focus ring", async ({
  open,
}) => {
  const visit = await open({ size: PHONE });
  await visit.page.keyboard.press("Tab");
  await visit.page.keyboard.press("Tab");
  const action = visit.page.locator(".bar .action");
  await expect(action).toBeFocused();
  // The ring is drawn 3 to 6 px above the action, where the fade begins.
  const { x, y, width } = await action.boundingBox();
  const { data, info } = await visit.pixels({
    x: x + width / 2,
    y: y - 5,
    width: 1,
    height: 1,
  });
  expect([...data.subarray(0, info.channels)].slice(0, 3)).toEqual([
    255, 255, 255,
  ]);
});

for (const [name, size] of [
  ["computer", DESKTOP],
  ["phone", PHONE],
]) {
  test(`US-04/AC-9: the logo with the name stays all the way, on a ${name}`, async ({
    open,
  }) => {
    const visit = await open({ size });
    const { length } = await visit.place();
    const logo = visit.page.locator(".header svg");
    for (let windows = 0; windows <= length; windows += 0.5) {
      await visit.scrollTo(windows);
      await visit.pass(50);
      await expect(logo).toBeVisible();
      await expect(logo).toBeInViewport({ ratio: 1 });
      const free = await logo.evaluate((element) => {
        const { left, top, width, height } = element.getBoundingClientRect();
        const highest = document.elementFromPoint(
          left + width / 2,
          top + height / 2,
        );
        return Boolean(highest.closest(".header"));
      });
      expect(free, "nothing lies over it").toBe(true);
    }
  });
}

test("the contact section has all six entries", async ({ open }) => {
  const visit = await open();
  const rows = await visit.page
    .locator(".contact dt")
    .evaluateAll((labels) =>
      labels.map((label) => [
        label.textContent,
        label.nextElementSibling.textContent,
      ]),
    );
  expect(rows).toEqual([
    ["Telefon", "Nömrə əlavə olunacaq"],
    ["WhatsApp", "Nömrə əlavə olunacaq"],
    ["E-poçt", "E-poçt əlavə olunacaq"],
    ["Sosial şəbəkələr", "Keçidlər əlavə olunacaq"],
    ["Ünvan", "Ünvan əlavə olunacaq"],
    ["İş saatları", "İş saatları əlavə olunacaq"],
  ]);
});

for (const width of [320, 1280]) {
  test(`with enlarged text spacing nothing is cut off, ${width} px wide`, async ({
    open,
  }) => {
    const visit = await open({ size: { width, height: 720 } });
    // WCAG 1.4.12.
    await visit.style(`* {
      letter-spacing: 0.12em !important;
      word-spacing: 0.16em !important;
      line-height: 1.5 !important;
    }
    p { margin-bottom: 2em !important }`);
    const { wide, cut } = await visit.page.evaluate(() => {
      const texts = document.querySelectorAll(
        "h1, h3, h2.title, p, dt, dd, .more-line, .action",
      );
      return {
        wide: document.documentElement.scrollWidth,
        cut: [...texts].flatMap((element) => {
          const label = document.createRange();
          label.selectNodeContents(element);
          const { left, right, width: size } = label.getBoundingClientRect();
          return size && (left < 0 || right > innerWidth)
            ? [element.textContent]
            : [];
        }),
      };
    });
    expect(cut).toEqual([]);
    expect(wide).toBe(width);
  });
}

test("without its font the page is still readable", async ({ open }) => {
  const visit = await open({
    size: PHONE,
    before: (page) => page.route("**/*.woff2", (route) => route.abort()),
  });
  await expect(visit.page.getByRole("heading", { level: 1 })).toBeInViewport({
    ratio: 1,
  });
  await visit.arrive();
  const wide = await visit.page.evaluate(
    () => document.documentElement.scrollWidth,
  );
  expect(wide).toBe(PHONE.width);
});

for (const [name, options] of [
  ["computer with 3D", {}],
  ["phone with 3D", { size: PHONE }],
  ["low window with 3D", { size: { width: 640, height: 360 } }],
  ["phone, still version", { size: PHONE, reducedMotion: true }],
]) {
  test(`axe finds nothing: ${name}`, async ({ open }) => {
    const visit = await open({ ...options, realTime: true });
    if (!options.reducedMotion) {
      await expect(visit.html).toHaveAttribute("data-view", "3d");
    }
    const { violations } = await new AxeBuilder({
      page: visit.page,
    }).analyze();
    expect(violations.map(({ id, nodes }) => [id, nodes.length])).toEqual([]);
  });
}

test("a whole visit stores nothing", async ({ open }) => {
  const visit = await open();
  await visit.arrive();
  await visit.scrollTo("contact");
  await visit.pass(1500);
  await visit.stopControl.click();
  await visit.pass(100);
  const stored = await visit.page.evaluate(async () => ({
    cookies: document.cookie,
    local: localStorage.length,
    session: sessionStorage.length,
    databases: (await indexedDB.databases()).length,
  }));
  expect(stored).toEqual({ cookies: "", local: 0, session: 0, databases: 0 });
  expect(await visit.page.context().cookies()).toEqual([]);
});
