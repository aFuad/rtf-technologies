/** What holds for the whole page, in every language: US-08, US-10, US-12. */
import AxeBuilder from "@axe-core/playwright";
import { DESKTOP, PHONE, expect, test } from "./support/visit.js";

for (const [lang, path] of Object.entries({ en: "en.html", ru: "ru.html" })) {
  test(`axe finds nothing in ${lang}, with contact details`, async ({
    open,
  }) => {
    const visit = await open({
      path,
      size: PHONE,
      reducedMotion: true,
      realTime: true,
      settings: { telefon: "99 999 99 99", email: "ad@example.com" },
    });
    const { violations } = await new AxeBuilder({
      page: visit.page,
    }).analyze();
    expect(violations.map(({ id, nodes }) => [id, nodes.length])).toEqual([]);
  });
}

for (const size of [{ width: 1071, height: 924 }, PHONE]) {
  test(`US-10/AC-11: no section has a ground of its own, ${size.width} x ${size.height}`, async ({
    open,
  }) => {
    const visit = await open({ size });
    await visit.arrive();
    const grounds = await visit.page.evaluate(() =>
      [
        document.body,
        ...document.querySelectorAll("main, main > *, section, .flight"),
      ]
        .flatMap((element) =>
          [undefined, "::before", "::after"].map((part) => {
            const { content, backgroundColor, backgroundImage } =
              getComputedStyle(element, part);
            if (part && content === "none")
              return ["", "rgba(0, 0, 0, 0)", "none"];
            return [
              element.id || element.className || element.tagName,
              backgroundColor,
              backgroundImage,
            ];
          }),
        )
        .filter(
          ([, color, image]) =>
            color !== "rgba(0, 0, 0, 0)" || image !== "none",
        )
        .map(([name]) => name),
    );
    // The bar and the stop control are controls, not sections.
    expect(
      grounds.filter((name) => !["bar", "stop", "BODY"].includes(name)),
    ).toEqual([]);
    // The canvas fills the window at every step.
    const { length } = await visit.place();
    for (let windows = 0; windows <= length - 1; windows += 0.5) {
      await visit.scrollTo(windows);
      const box = await visit.page.locator("canvas").boundingBox();
      expect(box.y).toBeLessThanOrEqual(0);
      expect(box.y + box.height).toBeGreaterThanOrEqual(size.height);
      expect(box.width).toBeGreaterThanOrEqual(size.width);
    }
  });
}

test("US-12/AC-5: nothing in 'where to start' competes with the call", async ({
  open,
}) => {
  for (const size of [PHONE, DESKTOP]) {
    const visit = await open({ size });
    await expect(
      visit.page.locator("#begin :is(a, button, [tabindex='0'])"),
    ).toHaveCount(0);
  }
});

test.describe("US-08/AC-7: a settings file that cannot be used", () => {
  for (const [name, answer] of [
    ["damaged", { contentType: "text/javascript", body: "window.RTF = {" }],
    ["missing", { status: 404, body: "" }],
  ]) {
    test(name, async ({ open, address }) => {
      for (const at of [address.visitor, address.own]) {
        const visit = await open({
          at,
          before: (page) =>
            page.route("**/settings.js", (route) => route.fulfill(answer)),
        });
        await visit.arrive();
        // The damaged file itself is the one error there may be.
        if (name === "damaged") {
          expect(visit.errors).toHaveLength(1);
          visit.errors.length = 0;
        }
        await expect(visit.page.locator(".contact dt")).toHaveCount(6);
        await expect(visit.page.locator(".action").first()).toHaveText("Əlaqə");
        const notice = visit.page.locator(".notice");
        if (at === address.visitor) await expect(notice).toHaveCount(0);
        else await expect(notice).toContainText("1 məlumat qəbul edilmədi");
      }
    });
  }
});

test.describe("US-08/AC-12: the Founder learns why the 3D is missing", () => {
  for (const [name, options, reason] of [
    ["reduced motion", { reducedMotion: true }, /animasiya effektləri/],
    ["software rendering", { graphicsCard: null }, /qrafik sürətləndirməni/],
    [
      "file blocked",
      { before: (page) => page.route("**/scene.js", (r) => r.abort()) },
      /faylı yüklənmədi/,
    ],
  ]) {
    test(name, async ({ open, address }) => {
      const visit = await open({ ...options, at: address.own });
      const notice = visit.page.locator(".notice");
      await expect(async () => {
        await visit.pass(100);
        await expect(notice).toBeVisible({ timeout: 50 });
      }).toPass();
      await notice.getByRole("button", { name: "Ətraflı" }).click();
      await expect(notice.getByRole("listitem")).toHaveText([reason]);
      const visitor = await open(options);
      await visitor.pass(1000);
      await expect(visitor.page.locator(".notice")).toHaveCount(0);
    });
  }
});

test("I-62: the 3D is lost while stopped, and the other language opens stopped", async ({
  open,
}) => {
  const visit = await open();
  await visit.arrive();
  await visit.stopControl.click();
  await visit.lose3d();
  await visit.page.getByRole("link", { name: "English" }).click();
  await expect(visit.html).toHaveAttribute("lang", "en");
  await visit.pass(3000);
  await expect(visit.html).toHaveAttribute("data-reason", "stopped");
  expect(new URL(visit.page.url()).search).toBe("");
});

test("I-62: switched in mid-flight, the section it leads to opens", async ({
  open,
}) => {
  const visit = await open();
  await visit.arrive();
  // The end of the flight from web to artificial intelligence.
  const end = await visit.page.evaluate(
    () =>
      (document.querySelector("#ai").getBoundingClientRect().top + scrollY) /
      innerHeight,
  );
  await visit.scrollTo(end - 0.8);
  await visit.pass(1000);
  await visit.page.getByRole("link", { name: "Русский" }).click();
  await expect(visit.html).toHaveAttribute("lang", "ru");
  expect(new URL(visit.page.url()).hash).toBe("#ai");
  await expect(visit.page.locator("#ai-title")).toBeInViewport();
});

test("the Founder's notice by keyboard: open, close, and the focus goes on", async ({
  open,
  address,
}) => {
  const visit = await open({ at: address.own, settings: { telefon: "later" } });
  const { keyboard } = visit.page;
  const notice = visit.page.locator(".notice");
  const details = notice.locator("button").first();
  const close = notice.getByRole("button", { name: "Bağla" });
  await keyboard.press("Tab");
  await expect(details).toBeFocused();
  await expect(details).toHaveAttribute("aria-expanded", "false");
  await keyboard.press("Enter");
  await expect(details).toHaveAttribute("aria-expanded", "true");
  await expect(notice.getByRole("listitem")).toBeVisible();
  await keyboard.press("Space");
  await expect(notice.getByRole("listitem")).toBeHidden();
  await keyboard.press("Tab");
  await expect(close).toBeFocused();
  await keyboard.press("Enter");
  await expect(notice).toHaveCount(0);
  await expect(visit.page.locator(".skip")).toBeFocused();
  expect((await visit.place()).scrolled).toBe(0);
});
