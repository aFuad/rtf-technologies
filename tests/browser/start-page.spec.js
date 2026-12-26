/** The Founder's double click, from folders with difficult names: TS-55. */
import { cp, mkdir, mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { expect, test as base } from "./support/visit.js";

const START_PAGE = fileURLToPath(
  new URL("../../SAYTI-AC.html", import.meta.url),
);

const test = base.extend({
  /** The folder as the Founder gets it, still without the site. */
  folder: async ({}, use) => {
    const parent = await mkdtemp(join(tmpdir(), "rtf-folder-"));
    const folder = join(parent, "Yeni qovluq ə & (1) #%20");
    await mkdir(folder);
    await cp(START_PAGE, join(folder, "SAYTI-AC.html"));
    await use(folder);
    await rm(parent, { recursive: true, force: true });
  },
});

const fileAddress = (folder, name) => pathToFileURL(join(folder, name)).href;

test("the start page opens the site, and the 3D runs from a folder", async ({
  open,
  folder,
  site,
}) => {
  await cp(site, join(folder, "site"), { recursive: true });
  const visit = await open({ at: fileAddress(folder, "SAYTI-AC.html") });
  await visit.page.waitForURL(fileAddress(folder, "site/index.html"));
  await expect(visit.page.getByRole("heading", { level: 1 })).toBeVisible();
  await visit.arrive();
  const font = await visit.page.evaluate(() =>
    [...document.fonts].some(
      ({ family, status }) => /Geologica/.test(family) && status === "loaded",
    ),
  );
  expect(font).toBe(true);
  for (const url of visit.requests) expect(url).toMatch(/^file:/);
});

test("without the site it says to extract the ZIP", async ({
  open,
  folder,
}) => {
  const visit = await open({ at: fileAddress(folder, "SAYTI-AC.html") });
  await expect(
    visit.page.getByRole("heading", {
      name: "Əvvəlcə qovluğu ZIP-dən çıxarın",
    }),
  ).toBeVisible();
  await expect(visit.page.getByRole("link", { name: "Saytı aç" })).toBeHidden();
});
