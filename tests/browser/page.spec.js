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
    for (let press = 0; press < 7; press++) {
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
      "Azərbaycan",
      "English",
      "Русский",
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
  // The skip link, three languages, then the action.
  for (let press = 0; press < 5; press++) {
    await visit.page.keyboard.press("Tab");
  }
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
  test(`US-04/AC-9: the logo with the name is there while the R can be seen, on a ${name}`, async ({
    open,
  }) => {
    const visit = await open({ size });
    await visit.arrive();
    const { length } = await visit.place();
    const logo = visit.page.locator(".header svg");
    const checked = [];
    let away = 0;
    for (let windows = 0; windows <= length; windows += 0.5) {
      await visit.scrollTo(windows);
      await visit.pass(1000);
      await visit.finishTransitions();
      const { position } = await visit.state();
      // On phones the row leaves among the buildings (motion.md, section 8).
      if (size === PHONE && position > 0.55 && position < 4.35) {
        // Not at the two limits themselves, .6 and 4.3.
        if (position > 0.65 && position < 4.25) {
          await expect(logo, `at ${position}`).not.toBeInViewport();
          away++;
        }
        continue;
      }
      checked.push(position);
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
    expect(checked[0]).toBe(0);
    expect(checked.at(-1)).toBe(5);
    if (size === PHONE) expect(away).toBeGreaterThan(10);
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
    ["Sosial media", "Keçidlər əlavə olunacaq"],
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
    const { wide, cut, over, hidden } = await visit.page.evaluate(() => {
      const texts = document.querySelectorAll(
        "h1, h3, h2.title, p, li, dt, dd, .more-line, .action",
      );
      return {
        wide: document.documentElement.scrollWidth,
        // Up and down: no text runs into another one of its section.
        over: [...document.querySelectorAll("main .text")].flatMap((text) => {
          const boxes = [
            ...text.querySelectorAll("h1, h2, h3, p, li, dt, dd, .more-line"),
          ]
            .map((element) => {
              const label = document.createRange();
              label.selectNodeContents(element);
              return [element.textContent, label.getBoundingClientRect()];
            })
            .filter(([, { width }]) => width);
          return boxes
            .filter(([, a], index) =>
              boxes
                .slice(index + 1)
                .some(
                  ([, b]) =>
                    a.top < b.bottom - 1 &&
                    b.top < a.bottom - 1 &&
                    a.left < b.right &&
                    b.left < a.right,
                ),
            )
            .map(([name]) => name);
        }),
        hidden: [...document.querySelectorAll("main *")]
          .filter(
            (element) =>
              getComputedStyle(element).overflowY !== "visible" &&
              element.scrollHeight > element.clientHeight + 1 &&
              // Labels only for screen readers are one pixel large.
              element.clientWidth > 2,
          )
          .map(({ className }) => className),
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
    expect(over).toEqual([]);
    expect(hidden).toEqual([]);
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

for (const path of ["#idea", "en.html#idea", "ru.html#idea"]) {
  test(`I-87: a late typeface does not move the idea away, ${path}`, async ({
    open,
  }) => {
    const size = { width: 1920, height: 1080 };
    const top = async (before) => {
      const visit = await open({ path, size, reducedMotion: true, before });
      await visit.pass(500);
      return visit.page.evaluate(
        () => document.querySelector("#idea").getBoundingClientRect().top,
      );
    };
    let late = 0;
    const moved = await top((page) =>
      page.route("**/*.woff2", async (route) => {
        // Only when the browser has gone to the section.
        await page.waitForFunction(() => scrollY > 0);
        late++;
        await route.continue();
      }),
    );
    expect(late).toBeGreaterThan(0);
    expect(Math.abs(moved - (await top()))).toBeLessThan(3);
  });
}

for (const width of [480, 568]) {
  for (const path of ["", "en.html", "ru.html"]) {
    test(`I-66: the whole offer is free above the button, ${width} x 320, ${path || "az"}`, async ({
      open,
    }) => {
      const visit = await open({
        path,
        size: { width, height: 320 },
        reducedMotion: true,
        settings: { telefon: "99 999 99 99" },
      });
      const { offer, others } = await visit.page.evaluate(() => {
        const box = (element) => {
          const { left, right, top, bottom } = element.getBoundingClientRect();
          return { name: element.className, left, right, top, bottom };
        };
        return {
          offer: box(document.querySelector(".offer")),
          others: [...document.querySelectorAll(".action, .more, .header-logo")]
            .map(box)
            .filter(({ left, right }) => right > left),
        };
      });
      expect(others.map(({ name }) => name)).toEqual(
        expect.arrayContaining(["action", "more", "header-logo"]),
      );
      expect(offer.top).toBeGreaterThanOrEqual(0);
      const over = others.filter(
        ({ left, right, top, bottom }) =>
          left < offer.right &&
          right > offer.left &&
          top < offer.bottom &&
          bottom > offer.top,
      );
      expect(over).toEqual([]);
      const button = others.find(({ name }) => name === "action");
      expect(button.top).toBeGreaterThan(offer.bottom);
    });
  }
}
