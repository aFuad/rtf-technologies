/**
 * Contact details, the call action and the Founder's notice: US-01/AC-3 and 4,
 * US-02, US-08/AC-10, 11, 13 and 17, US-14. All details are artificial.
 */
import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { withShareTags } from "../../tools/share-tags.mjs";
import { PHONE, expect, test } from "./support/visit.js";

const PHONE_ONLY = { telefon: "99 999 99 99" };
const ALL = {
  telefon: "+994 99 999 99 99",
  whatsapp: "099 999 99 98",
  email: "ad@example.com",
  unvan: { az: "Nümunə küçəsi 1", en: "1 Example Street", ru: "" },
  is_saatlari: { az: "00:00 – 00:00", en: "", ru: "" },
  sosial: ["https://www.instagram.com/example", "https://example.org/ad"],
};
const NUMBER = "+994 99 999 99 99";
const TEL = "tel:+994999999999";

const LANGUAGES = {
  az: { path: "", contact: "Əlaqə", call: `Zəng et: ${NUMBER}` },
  en: { path: "en.html", contact: "Contact", call: `Call ${NUMBER}` },
  ru: { path: "ru.html", contact: "Контакты", call: `Позвонить: ${NUMBER}` },
};

const rowsOf = (visit) =>
  visit.page
    .locator(".contact dt")
    .evaluateAll((labels) =>
      labels.map((label) => [
        label.textContent,
        label.nextElementSibling.textContent,
      ]),
    );

for (const [lang, { path, contact, call }] of Object.entries(LANGUAGES)) {
  test(`${lang}: without details there are placeholders and nothing to press`, async ({
    open,
  }) => {
    const visit = await open({ path });
    const rows = await rowsOf(visit);
    expect(rows).toHaveLength(6);
    for (const [label, value] of rows) {
      expect(label).not.toBe("");
      expect(value).not.toMatch(/\d|@|http/);
      expect(value).not.toBe("");
    }
    await expect(visit.page.locator(".contact a")).toHaveCount(0);
    await expect(visit.page.locator("[data-write]")).toBeHidden();
    await expect(visit.page.locator('a[href^="tel:"]')).toHaveCount(0);
    for (const action of await visit.page.locator(".action").all()) {
      await expect(action).toHaveText(contact);
      await expect(action).toHaveAttribute("href", "#contact");
    }
  });

  test(`${lang}: with all details each is a link or a text`, async ({
    open,
  }) => {
    const visit = await open({ path, settings: ALL });
    const section = visit.page.locator(".contact");
    const actions = await visit.page.locator(".action").all();
    expect(actions.length).toBeGreaterThan(1);
    for (const action of actions) {
      await expect(action).toHaveAttribute("href", TEL);
      await expect(action).toHaveAttribute("aria-label", call);
    }
    await expect(section.getByRole("link", { name: call })).toHaveText(NUMBER);
    const links = await section
      .getByRole("link")
      .evaluateAll((all) => all.map((link) => link.getAttribute("href")));
    expect(links).toEqual([
      TEL,
      "https://wa.me/994999999998",
      "mailto:ad@example.com",
      ...ALL.sosial,
    ]);
    await expect(section.locator("[data-write]")).toBeVisible();
    // Five rows: the phone number stands above them.
    const values = (await rowsOf(visit)).map(([, value]) => value);
    expect(values).toHaveLength(5);
    expect(values[2]).toBe("Instagramexample.org");
    // BR-09: a missing translation shows the Azerbaijani text, marked as such.
    const address = lang === "en" ? ALL.unvan.en : ALL.unvan.az;
    expect(values.slice(3)).toEqual([address, ALL.is_saatlari.az]);
    if (lang !== "az") {
      await expect(section.locator("dd").last()).toHaveAttribute("lang", "az");
    }
  });
}

test("US-02/AC-4: with phone and email, nothing is left of the others", async ({
  open,
}) => {
  const visit = await open({
    settings: { ...PHONE_ONLY, email: "ad@example.com" },
  });
  expect(await rowsOf(visit)).toEqual([["E-poçt", "ad@example.com"]]);
  await expect(visit.page.locator("[data-write]")).toBeVisible();
  // US-14/AC-1: only the title stands above the number, the line right below.
  const order = await visit.page
    .locator(".contact .text > *")
    .evaluateAll((all) => all.map(({ id, className }) => id || className));
  expect(order.slice(0, 3)).toEqual([
    "contact-title",
    "contact-number",
    "write",
  ]);
});

test("US-14/AC-2: with only a phone there is no line about writing", async ({
  open,
}) => {
  const visit = await open({ settings: PHONE_ONLY });
  await expect(visit.page.locator(".contact-number")).toHaveText(NUMBER);
  await expect(visit.page.locator("[data-write]")).toBeHidden();
  await expect(visit.page.locator(".contact dl")).toHaveCount(0);
});

test("US-02/AC-5: with only an email the phone keeps its placeholder", async ({
  open,
}) => {
  const visit = await open({ settings: { email: "ad@example.com" } });
  const rows = await rowsOf(visit);
  expect(rows).toHaveLength(6);
  expect(rows[0]).toEqual(["Telefon", "Nömrə əlavə olunacaq"]);
  expect(rows[2]).toEqual(["E-poçt", "ad@example.com"]);
  await expect(visit.page.locator("[data-write]")).toBeHidden();
  await expect(visit.page.locator(".action").first()).toHaveText("Əlaqə");
});

test.describe("US-02/AC-1: the number can be selected and still calls", () => {
  /** Counts the clicks that would open the dialler, and opens none. */
  async function openNumber(open, options) {
    const visit = await open({ ...options, settings: PHONE_ONLY });
    await visit.page.evaluate(() => {
      window.calls = [];
      addEventListener("click", (event) => {
        const link = event.target.closest?.('a[href^="tel:"]');
        if (link && !event.defaultPrevented) calls.push(link.href);
        event.preventDefault();
      });
    });
    await visit.scrollTo("contact");
    await visit.pass(1500);
    const number = visit.page.locator(".contact-number");
    await number.scrollIntoViewIfNeeded();
    return { visit, number, calls: () => visit.page.evaluate(() => calls) };
  }

  test("dragging over it selects and does not call", async ({ open }) => {
    const { visit, number, calls } = await openNumber(open);
    const { x, y, width, height } = await number.boundingBox();
    const { mouse } = visit.page;
    for (const [from, to] of [
      [x + 1, x + width - 1],
      [x + width - 1, x + 1],
    ]) {
      await mouse.move(from, y + height / 2);
      await mouse.down();
      await mouse.move((from + to) / 2, y + height / 2, { steps: 5 });
      await mouse.move(to, y + height / 2, { steps: 5 });
      await mouse.up();
      const selected = await visit.page.evaluate(() => String(getSelection()));
      expect(selected.replace(/\D/g, "").length).toBeGreaterThan(9);
      expect(await calls()).toEqual([]);
      // Takes the selection away again.
      await mouse.click(5, 400);
    }
  });

  test("a click and Enter call", async ({ open }) => {
    const { visit, number, calls } = await openNumber(open);
    await number.click();
    expect(await calls()).toEqual([TEL]);
    await number.focus();
    await visit.page.keyboard.press("Enter");
    expect(await calls()).toEqual([TEL, TEL]);
  });

  test("a tap calls, on the number and on the fixed action", async ({
    open,
  }) => {
    const { visit, number, calls } = await openNumber(open, {
      size: PHONE,
      touch: true,
    });
    await number.tap();
    expect(await calls()).toEqual([TEL]);
    await visit.page.locator(".bar .action").tap();
    expect(await calls()).toEqual([TEL, TEL]);
  });
});

test.describe("the Founder's notice", () => {
  const WRONG = {
    telefon: "later",
    whatsapp: "99 999 99 9",
    email: "ad.example.com",
    sosial: ["example"],
    sayt_unvani: "example",
    unvan: { az: "a".repeat(121), en: "", ru: "" },
  };

  test("on the own computer it names every rejected entry", async ({
    open,
    address,
  }) => {
    const visit = await open({ at: address.own, settings: WRONG });
    const notice = visit.page.locator(".notice");
    await expect(notice).toContainText("6 məlumat qəbul edilmədi");
    await notice.getByRole("button", { name: "Ətraflı" }).click();
    const items = await notice.getByRole("listitem").allTextContents();
    expect(items).toHaveLength(6);
    for (const name of [
      "Telefon",
      "WhatsApp",
      "E-poçt",
      "Sosial şəbəkə",
      "Sayt ünvanı",
      "Ünvan",
    ]) {
      expect(items.filter((text) => text.startsWith(name))).toHaveLength(1);
    }
    // US-08/AC-6: the entries count as empty.
    await expect(visit.page.locator(".action").first()).toHaveText("Əlaqə");
    await expect(visit.page.locator(".contact a")).toHaveCount(0);
    await notice.getByRole("button", { name: "Bağla" }).click();
    await expect(notice).toHaveCount(0);
  });

  test("a visitor never gets it", async ({ open }) => {
    const visit = await open({ settings: WRONG });
    await visit.pass(1000);
    await expect(visit.page.locator(".notice")).toHaveCount(0);
    await expect(visit.page.locator(".action").first()).toHaveText("Əlaqə");
  });

  test("with empty entries and running 3D there is none", async ({
    open,
    address,
  }) => {
    const visit = await open({ at: address.own });
    await visit.arrive();
    await visit.pass(1000);
    await expect(visit.page.locator(".notice")).toHaveCount(0);
  });

  test("US-08/AC-17: a new site address, until it stands in the page", async ({
    open,
    address,
    site,
  }) => {
    const settings = { sayt_unvani: "https://example.com/" };
    const before = await open({ at: address.own, settings });
    await expect(before.page.locator(".notice")).toContainText(
      "keçid önizləməsi hazır deyil",
    );
    const html = await readFile(join(site, "index.html"), "utf8");
    const written = withShareTags(html, {
      site: settings.sayt_unvani,
      file: "index.html",
      locale: "az_AZ",
      picture: false,
    });
    expect(written).not.toBe(html);
    const after = await open({
      at: address.own,
      settings,
      before: (page) =>
        page.route(address.own, (route) =>
          route.fulfill({ contentType: "text/html", body: written }),
        ),
    });
    await after.pass(200);
    await expect(after.page.locator(".notice")).toHaveCount(0);
  });
});
