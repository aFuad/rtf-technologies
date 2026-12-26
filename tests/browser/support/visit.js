/**
 * The site as the tests see it: a fresh build in a temporary folder, served at
 * three kinds of address, and a `visit` whose time the test moves itself.
 */
import { execFile } from "node:child_process";
import { mkdtemp, readFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { promisify } from "node:util";
import { test as base, expect } from "@playwright/test";
import sharp from "sharp";
import { startServer } from "../../../tools/serve.mjs";
import { controlPage } from "./in-page.js";

export { expect };

const tool = (name) =>
  fileURLToPath(new URL(`../../../tools/${name}`, import.meta.url));

/** Window sizes, each of another kind. */
export const DESKTOP = { width: 1280, height: 800 };
export const PHONE = { width: 390, height: 844 };
export const SMALL_PHONE = { width: 360, height: 640 };
export const LOW = { width: 844, height: 390 };

/** Milliseconds between two frames at so many frames a second. */
export const at = (framesPerSecond) => 1000 / framesPerSecond;

/** Real time between two looks at something that the browser itself works on. */
const LOOK_AGAIN = 20;

class Visit {
  /** @param {import("@playwright/test").Page} page */
  constructor(page) {
    this.page = page;
    this.stopControl = page.getByRole("button", {
      name: /^(Hərəkəti|Stop|Resume|Остановить|Включить)/,
    });
    this.html = page.locator("html");
    /** Errors that a visitor's browser would report. */
    this.errors = [];
    this.requests = [];
    page.on("pageerror", (error) => this.errors.push(error.message));
    page.on("request", (request) => this.requests.push(request.url()));
  }

  /** Lets so many milliseconds of the page's own time pass. */
  async pass(milliseconds) {
    await this.page.clock.runFor(milliseconds);
  }

  /** @param {Record<string, any>} values see `control` in `in-page.js` */
  async set(values) {
    await this.page.evaluate((v) => Object.assign(control, v), values);
  }

  get(name) {
    return this.page.evaluate((key) => control[key], name);
  }

  /** A new window size. The page learns it in its next frame. */
  async resize(size) {
    await this.page.setViewportSize(size);
    await this.page.waitForFunction(() => control.resized);
  }

  /** `data-…` of `<html>`: view, reason, level, kind, length. */
  data() {
    return this.page.evaluate(() => ({ ...document.documentElement.dataset }));
  }

  state() {
    return this.page.evaluate(() => sceneAccess.scene.inspect.state());
  }

  hide(hidden) {
    return this.page.evaluate((value) => control.hide(value), hidden);
  }

  /** Begins the record anew with the present frame, to see what follows it. */
  async recordFromHere() {
    await this.page.evaluate(() => {
      control.seen = control.seen.slice(-1);
    });
  }

  /** Where the page is, in windows, and how long it is. */
  place() {
    return this.page.evaluate(() => ({
      scrolled: scrollY / innerHeight,
      length: document.documentElement.scrollHeight / innerHeight,
    }));
  }

  /**
   * At once, as by dragging the scrollbar, and until the page has heard of it.
   * @param {number | string} target windows from the top, or a section's id
   */
  async scrollTo(target) {
    await this.page.evaluate(async (to) => {
      const top =
        typeof to === "number"
          ? to * innerHeight
          : document.getElementById(to).getBoundingClientRect().top + scrollY;
      const before = scrollY;
      const heard = new Promise((done) =>
        addEventListener("scroll", done, { once: true }),
      );
      scrollTo({ top, behavior: "instant" });
      if (scrollY !== before) await heard;
    }, target);
  }

  /**
   * Scrolls evenly, frame by frame, and stays there.
   * @param {number} to windows from the top
   * @param {number} seconds
   */
  async glideTo(to, seconds) {
    await this.page.evaluate(
      ([end, duration]) => {
        const start = scrollY / innerHeight;
        const since = performance.now();
        control.beforeFrame = (now) => {
          const part = Math.min(1, (now - since) / 1000 / duration);
          scrollTo(0, (start + (end - start) * part) * innerHeight);
          if (part === 1) control.beforeFrame = undefined;
        };
      },
      [to, seconds],
    );
    await this.pass(seconds * 1000 + 50);
  }

  /** As when the graphics chip fails or the phone needs its memory. */
  async lose3d() {
    await this.page.evaluate(() =>
      document
        .querySelector("canvas")
        .getContext("webgl2")
        .getExtension("WEBGL_lose_context")
        .loseContext(),
    );
    await expect(this.html).toHaveAttribute("data-reason", "context-lost");
  }

  /** The 3D has ended for good: it draws nothing and has given its memory back. */
  async expectGone() {
    const pictures = await this.get("pictures");
    await this.pass(2000);
    expect(await this.get("pictures"), "drawn unseen").toBe(pictures);
    const released = await this.page.evaluate(() =>
      document.querySelector("canvas").getContext("webgl2").isContextLost(),
    );
    expect(released, "graphics memory released").toBe(true);
  }

  /** The section in the middle of the window, or none during a flight. */
  section() {
    return this.page.evaluate(
      () =>
        [...document.querySelectorAll("[data-section]")].find((section) => {
          const { top, bottom } = section.getBoundingClientRect();
          return top <= innerHeight / 2 && bottom > innerHeight / 2;
        })?.id,
    );
  }

  /**
   * Passes time in small steps until something is true. Loading files and
   * preparing shaders take real time, so it also waits a little each time.
   * @param {() => any} condition runs in the page
   */
  async passUntil(condition, step = 10) {
    await expect(async () => {
      await this.pass(step);
      expect(await this.page.evaluate(condition)).toBeTruthy();
    }).toPass({ intervals: [LOOK_AGAIN] });
  }

  /** Until the 3D is there and fully faded in. */
  async arrive() {
    await this.passUntil(() => document.documentElement.dataset.view === "3d");
    await this.finishTransitions();
  }

  /** The page's own transitions run in real time. This ends them at once. */
  async finishTransitions() {
    await this.page.evaluate(() => {
      for (const animation of document.getAnimations()) animation.finish();
    });
  }

  /** Adds a style for the test. The page's own rules forbid a `<style>`. */
  async style(css) {
    await this.page.evaluate((text) => {
      const sheet = new CSSStyleSheet();
      sheet.replaceSync(text);
      document.adoptedStyleSheets = [sheet];
    }, css);
  }

  /** Leaves only one of the layers behind the page visible. */
  async showOnly(layer) {
    const others = `body > :not(${layer})`;
    await this.style(
      `${others}, ${others} * { visibility: hidden !important }`,
    );
  }

  /** A part of the window as raw pixels: `{ data, info }`. */
  async pixels(clip) {
    const picture = await this.page.screenshot({ clip });
    return sharp(picture).raw().toBuffer({ resolveWithObject: true });
  }
}

export const test = base.extend({
  launchOptions: [
    async ({ launchOptions }, use) =>
      use({
        ...launchOptions,
        args: [
          "--enable-unsafe-swiftshader",
          "--no-proxy-server",
          "--host-resolver-rules=MAP *.test 127.0.0.1",
        ],
      }),
    { scope: "worker" },
  ],

  /** The folder of a fresh build. */
  site: [
    async ({}, use) => {
      const folder = await mkdtemp(join(tmpdir(), "rtf-test-"));
      try {
        const site = join(folder, "site");
        await promisify(execFile)(process.execPath, [
          tool("build.mjs"),
          "--out",
          site,
        ]);
        await use(site);
      } finally {
        await rm(folder, { recursive: true, force: true });
      }
    },
    { scope: "worker" },
  ],

  /** Addresses of the site. */
  address: [
    async ({ site }, use) => {
      const plain = await startServer({ root: site, port: 0 });
      const phoneTest = await startServer({
        root: site,
        port: 0,
        statusLine: true,
      });
      await use({
        /** The Founder's own computer. */
        own: plain.url,
        visitor: plain.url.replace("localhost", "visitor.test"),
        /** The phone test, as seen from the phone. */
        phoneTest: phoneTest.url.replace("localhost", "home-network.test"),
      });
      await plain.close();
      await phoneTest.close();
    },
    { scope: "worker" },
  ],

  /**
   * Opens the page for a visitor and returns the visit. Time stands still
   * unless the test passes it.
   *
   * After the test: no script error, and nothing asked of another address.
   */
  open: async ({ browser, address, site }, use) => {
    const visits = [];
    /**
     * @param {object} [options]
     * @param {{ width: number, height: number }} [options.size]
     * @param {string} [options.at] the address, a visitor's when missing
     * @param {string} [options.path] added to the address
     * @param {number} [options.density] pixels of the screen for one of the page
     * @param {boolean} [options.touch]
     * @param {boolean} [options.reducedMotion]
     * @param {string | null} [options.graphicsCard] null: the browser's own,
     *   which is software and therefore refused
     * @param {Record<string, any>} [options.settings] what the Founder has
     *   typed into the settings file; only artificial contact details
     * @param {boolean} [options.realTime] time passes by itself
     * @param {(page: import("@playwright/test").Page) => Promise<any>} [options.before]
     *   before the page is opened
     * @param {"load" | "domcontentloaded"} [options.until] how far the page has
     *   to be loaded; "load" when missing
     */
    const open = async ({
      size = DESKTOP,
      at: where = address.visitor,
      path = "",
      density = 1,
      touch = false,
      reducedMotion = false,
      graphicsCard = "Adreno (TM) 660",
      settings,
      realTime = false,
      before,
      until = "load",
    } = {}) => {
      const context = await browser.newContext({
        viewport: size,
        deviceScaleFactor: density,
        hasTouch: touch,
        isMobile: touch,
        reducedMotion: reducedMotion ? "reduce" : "no-preference",
      });
      const page = await context.newPage();
      const visit = new Visit(page);
      visits.push({ visit, context, origin: new URL(where).origin });
      if (!realTime) {
        // The test's clock has no navigation entry, from which the page learns
        // that it was reloaded. Keep the browser's own.
        await page.addInitScript(() => {
          const real = performance;
          const ask = real.getEntriesByType.bind(real);
          window.realNavigation = () => ask("navigation");
        });
        await page.clock.install({ time: 0 });
        await page.clock.pauseAt(1000);
        await page.addInitScript(() => {
          const ask = performance.getEntriesByType?.bind(performance);
          performance.getEntriesByType = (type) =>
            type === "navigation" ? realNavigation() : (ask?.(type) ?? []);
        });
      }
      if (settings) {
        const file = await readFile(join(site, "settings.js"), "utf8");
        await page.route("**/settings.js", (route) =>
          route.fulfill({
            contentType: "text/javascript",
            body: `${file}\nObject.assign(RTF_SETTINGS, ${JSON.stringify(settings)});`,
          }),
        );
      }
      await page.addInitScript({ path: tool("scene-access.js") });
      await page.addInitScript(controlPage, { graphicsCard });
      await before?.(page);
      await page.goto(new URL(path, where).href, { waitUntil: until });
      await page.evaluate(() => document.fonts.ready);
      return visit;
    };

    await use(open);

    for (const { context } of visits) await context.close();
    for (const { visit, origin } of visits) {
      expect(visit.errors, "script errors").toEqual([]);
      const foreign = visit.requests.filter((url) => !url.startsWith(origin));
      if (origin !== "null") expect(foreign, "foreign requests").toEqual([]);
    }
  },
});

/**
 * Holds `scene.js` back. Give the result's `hold` as `before`.
 * @returns {{ hold: (page) => Promise<void>, release: () => void }}
 */
export function heldScene() {
  let release;
  const released = new Promise((done) => (release = done));
  return {
    hold: (page) =>
      page.route("**/scene.js", async (route) => {
        await released;
        await route.continue();
      }),
    release,
  };
}

/** Fades that begin in a record of frames. */
export function fadesIn(seen) {
  return seen.filter(
    ({ light }, index) => index > 0 && light < 1 && seen[index - 1].light === 1,
  ).length;
}

/** As on most computers, where a scrollbar takes part of the width. */
export const testWithScrollbar = test.extend({
  launchOptions: [
    async ({ launchOptions }, use) =>
      use({ ...launchOptions, ignoreDefaultArgs: ["--hide-scrollbars"] }),
    { scope: "worker" },
  ],
});

const madeUpPicture = sharp({
  create: { width: 60, height: 40, channels: 3, background: "#432" },
})
  .avif()
  .toBuffer();

/**
 * Made-up still pictures instead of the site's own, so that a test does not
 * depend on them. Give the result as `before`.
 * @param {(name: string) => "arrives" | "fails" | "hangs"} [fate]
 */
export const stillPictures =
  (fate = () => "arrives") =>
  (page) =>
    page.route("**/assets/still/*.avif", async (route) => {
      const what = fate(route.request().url().split("/").at(-1));
      if (what === "hangs") return;
      if (what === "fails") return route.abort();
      await route.fulfill({
        contentType: "image/avif",
        body: await madeUpPicture,
      });
    });
