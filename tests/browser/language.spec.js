/** Three languages, one page: US-06, US-01/AC-6 and BR-23. */
import { PHONE, expect, test } from "./support/visit.js";

const FILES = { az: "", en: "en.html", ru: "ru.html" };
const NAMES = { az: "Azərbaycan", en: "English", ru: "Русский" };

/**
 * Until the page stands as the visitor finds it. On phones the header row moves
 * once more when the 3D, or without it the section's picture, is there.
 */
async function settle(visit) {
  await visit.passUntil(() => {
    const { view, reason } = document.documentElement.dataset;
    if (view === "3d") return true;
    // Without a reason the 3D is still to come.
    return reason && document.querySelector('.still[data-state="shown"]');
  });
  // The row follows in the next frames.
  await visit.pass(100);
}

async function switchTo(visit, lang) {
  await settle(visit);
  // With the mouse itself. Playwright's `click()` scrolls the page when the row
  // is still sliding, and then the visitor would no longer be in the section.
  const link = visit.page
    .getByRole("navigation")
    .getByRole("link", { name: NAMES[lang] });
  let place;
  await expect(async () => {
    await visit.finishTransitions();
    place = await link.evaluate((element) => {
      const { x, y, width, height } = element.getBoundingClientRect();
      const middle = [x + width / 2, y + height / 2];
      const highest = document.elementFromPoint(...middle);
      return element.contains(highest) ? middle : undefined;
    });
    expect(place, "the link can be pressed").toBeTruthy();
  }).toPass();
  await visit.page.mouse.click(...place);
  await visit.page.waitForURL(
    (url) => url.pathname === `/${FILES[lang] || "index.html"}`,
  );
  await expect(visit.html).toHaveAttribute("lang", lang);
  await visit.page.evaluate(() => document.fonts.ready);
}

/** The section that the visitor reads: the one with the largest visible part. */
const reads = (visit) =>
  visit.page.evaluate(
    () =>
      [...document.querySelectorAll("[data-section]")]
        .map((section) => {
          const { top, bottom } = section.getBoundingClientRect();
          return [section.id, Math.min(bottom, innerHeight) - Math.max(top, 0)];
        })
        .sort((a, b) => b[1] - a[1])[0][0],
  );

test("US-06/AC-4 and AC-2: each address opens its language, with the switch", async ({
  open,
}) => {
  const titles = new Set();
  for (const lang of ["az", "en", "ru"]) {
    const visit = await open({
      path: FILES[lang],
      size: { width: 320, height: 568 },
    });
    await expect(visit.html).toHaveAttribute("lang", lang);
    const title = await visit.page.title();
    expect(title).toContain("RTF Technologies");
    titles.add(title);
    const links = visit.page.getByRole("navigation").getByRole("link");
    await expect(links).toHaveText(Object.values(NAMES));
    for (const link of await links.all()) {
      await expect(link).toBeInViewport({ ratio: 1 });
      await expect(link).toHaveAttribute("lang", /az|en|ru/);
    }
    await expect(
      visit.page.locator('.language[aria-current="page"]'),
    ).toHaveText(NAMES[lang]);
  }
  expect(titles.size).toBe(3);
});

for (const [name, options] of [
  ["computer", {}],
  ["phone", { size: PHONE }],
  ["phone, still version", { size: PHONE, reducedMotion: true }],
]) {
  test(`US-06/AC-3: the section stays, twice, on a ${name}`, async ({
    open,
  }) => {
    test.slow(); // fifteen pages
    for (const id of ["ai", "it", "begin", "idea", "contact"]) {
      const visit = await open({ ...options, path: `#${id}` });
      await visit.pass(100);
      expect(await reads(visit)).toBe(id);
      for (const lang of ["ru", "en"]) {
        await switchTo(visit, lang);
        await visit.pass(100);
        expect(await reads(visit), `${id} in ${lang}`).toBe(id);
        const { hash, search } = new URL(visit.page.url());
        expect({ hash, search }).toEqual({ hash: `#${id}`, search: "" });
      }
    }
  });
}

test("US-06/AC-5: Back returns to the previous language", async ({ open }) => {
  const visit = await open();
  await switchTo(visit, "ru");
  await visit.page.goBack();
  await expect(visit.html).toHaveAttribute("lang", "az");
});

test("US-04/AC-5: motion stays stopped in the other language and on Back", async ({
  open,
}) => {
  const visit = await open();
  await visit.arrive();
  await visit.stopControl.click();
  await visit.pass(100);
  await switchTo(visit, "en");
  await visit.pass(3000);
  await expect(visit.html).toHaveAttribute("data-reason", "stopped");
  expect(new URL(visit.page.url()).search).toBe("");
  await expect(visit.stopControl).toContainText("Resume motion");
  expect(await visit.get("pictures"), "never moved").toBeFalsy();
  // Resumed here, but the first page was left stopped.
  await visit.stopControl.click();
  await visit.arrive();
  await visit.page.goBack();
  await expect(visit.html).toHaveAttribute("lang", "az");
  await visit.pass(1000);
  await expect(visit.html).toHaveAttribute("data-reason", "stopped");
  await visit.page.goForward();
  await expect(visit.html).toHaveAttribute("lang", "en");
  await visit.arrive();
});

test("US-06/AC-9 and AC-10: the review note goes only where it was checked", async ({
  open,
}) => {
  for (const settings of [undefined, { ingilis_yoxlanilib: true }]) {
    for (const lang of ["az", "en", "ru"]) {
      const visit = await open({ path: FILES[lang], settings });
      const note = visit.page.locator(".review-note");
      const expected = lang === "ru" || (lang === "en" && !settings);
      if (expected) await expect(note).toBeVisible();
      else await expect(note.filter({ visible: true })).toHaveCount(0);
    }
  }
});

test("US-06/AC-6 and US-01/AC-6: same content, and the name is never wrong", async ({
  open,
}) => {
  const structures = [];
  for (const lang of ["az", "en", "ru"]) {
    const visit = await open({ path: FILES[lang] });
    const { structure, text } = await visit.page.evaluate(() => ({
      structure: [
        ...document.querySelectorAll(
          "main :is(section, h1, h2, h3, p, li, dt)",
        ),
      ].map(({ tagName, id }) => `${tagName} ${id}`),
      text: `${document.title} ${document.body.textContent}`,
    }));
    structures.push(structure);
    expect(text).not.toContain("RFT");
    expect(text.match(/RTF(?!\sTechnologies)/g) ?? []).toHaveLength(1);
    if (lang !== "ru")
      expect(text.replace("Русский", "")).not.toMatch(/[а-я]/i);
    if (lang !== "az") {
      expect(text.replace("Azərbaycan", "")).not.toMatch(/[əğışç]/i);
    }
  }
  expect(structures[1]).toEqual(structures[0]);
  expect(structures[2]).toEqual(structures[0]);
});

// 640 px is a window of 1280 px at 200% zoom.
for (const width of [320, 640]) {
  test(`US-06/AC-7: Russian fits, ${width} px wide`, async ({ open }) => {
    const visit = await open({
      path: "ru.html",
      size: { width, height: 568 },
      settings: {
        telefon: "99 999 99 99",
        whatsapp: "99 999 99 98",
        email: "very.long.example.address@subdomain.example.com",
      },
    });
    const { wide, cut } = await visit.page.evaluate(() => ({
      wide: document.documentElement.scrollWidth,
      cut: [
        ...document.querySelectorAll("h1, h2.title, h3, p, li, dt, dd, a"),
      ].flatMap((element) => {
        if (element.matches(".skip")) return [];
        const label = document.createRange();
        label.selectNodeContents(element);
        const { left, right, width } = label.getBoundingClientRect();
        return width && (left < 0 || right > innerWidth)
          ? [element.textContent]
          : [];
      }),
    }));
    expect(cut).toEqual([]);
    expect(wide).toBe(width);
  });
}

test("BR-23: three languages and no cookies, also after switching", async ({
  open,
}) => {
  const visit = await open();
  for (const lang of ["en", "ru", "az"]) {
    await switchTo(visit, lang);
    await visit.pass(500);
    const stored = await visit.page.evaluate(async () => ({
      cookies: document.cookie,
      local: localStorage.length,
      session: sessionStorage.length,
      databases: (await indexedDB.databases()).length,
      caches: globalThis.caches ? (await caches.keys()).length : 0,
    }));
    expect(stored).toEqual({
      cookies: "",
      local: 0,
      session: 0,
      databases: 0,
      caches: 0,
    });
  }
  expect(await visit.page.context().cookies()).toEqual([]);
});
