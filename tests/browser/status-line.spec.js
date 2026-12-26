/** The status line of the phone test: ux-spec.md, S-06; TS-61, TS-53. */
import { SMALL_PHONE, at, expect, heldScene, test } from "./support/visit.js";

const strip = (visit) => visit.page.locator("#status-line");
const lines = async (visit) => (await strip(visit).textContent()).split("\n");

/** It stands above the header, cuts nothing off, and covers nothing. */
async function expectRoom(visit, height) {
  await visit.finishTransitions();
  const box = await strip(visit).boundingBox();
  expect(box).toMatchObject({ x: 0, y: 0, height });
  const cutOff = await strip(visit).evaluate(
    (element) =>
      element.scrollWidth > element.clientWidth ||
      element.scrollHeight > element.clientHeight,
  );
  expect(cutOff).toBe(false);
  const logo = await visit.page.locator(".header svg").boundingBox();
  const offer = await visit.page
    .getByRole("heading", { level: 1 })
    .boundingBox();
  expect(logo.y).toBeGreaterThanOrEqual(height);
  expect(offer.y).toBeGreaterThanOrEqual(logo.y + logo.height);
  await expect(visit.page.getByRole("link", { name: "Əlaqə" })).toBeInViewport({
    ratio: 1,
  });
}

for (const size of [SMALL_PHONE, { width: 320, height: 520 }]) {
  test(`loading, running, stopped and lost, ${size.width} px wide`, async ({
    open,
    address,
  }) => {
    const scene = heldScene();
    const visit = await open({
      at: address.phoneTest,
      size,
      touch: true,
      before: scene.hold,
    });
    await visit.pass(100);
    expect(await lines(visit)).toEqual(["3D yüklənir"]);
    await expectRoom(visit, 26);

    scene.release();
    await visit.set({ frameTime: 25 });
    await visit.arrive();
    // At rest: 40 frames a second, no flight yet.
    await visit.pass(4000);
    expect(await lines(visit)).toEqual([
      "3D işləyir · Keyfiyyət: orta",
      "Saniyədə 40 kadr · Ortalama: 40,0",
      "Ən yavaş uçuş: – · Uçuş sayı: 0",
    ]);
    await expectRoom(visit, 62);

    await visit.stopControl.click();
    await visit.pass(1000);
    const stopped = await lines(visit);
    expect(stopped).toEqual([
      "3D yoxdur",
      "Səbəb: hərəkəti siz dayandırdınız",
      "Son ölçü · Keyfiyyət: orta",
      "Saniyədə 40 kadr · Ortalama: 40,0",
      "Ən yavaş uçuş: – · Uçuş sayı: 0",
    ]);
    await expectRoom(visit, 98);

    await visit.stopControl.click();
    await visit.pass(1000);
    expect((await lines(visit))[0]).toBe("3D işləyir · Keyfiyyət: orta");
    await visit.lose3d();
    await visit.pass(1000);
    const lost = await lines(visit);
    expect(lost.slice(0, 3)).toEqual([
      "3D yoxdur",
      "Səbəb: 3D qrafika işləmir",
      "Son ölçü · Keyfiyyət: orta",
    ]);
    await expectRoom(visit, 98);
  });
}

test("it counts flown flights of known speed, and not a faded one", async ({
  open,
  address,
}) => {
  const visit = await open({
    at: address.phoneTest,
    size: SMALL_PHONE,
    touch: true,
  });
  await visit.set({ frameTime: 25 });
  await visit.arrive();
  await visit.pass(3000);
  const flyTo = async (windows, seconds) => {
    await visit.glideTo(windows, seconds);
    await visit.pass(1500);
  };
  await flyTo(2.6, 5);
  expect((await lines(visit)).at(-1)).toBe(
    "Ən yavaş uçuş: 40,0 · Uçuş sayı: 1",
  );

  // 32 frames a second on the way up: 31,25 is cut off, not rounded.
  await visit.set({ frameTime: 32 });
  await flyTo(0, 5);
  expect((await lines(visit)).at(-1)).toBe(
    "Ən yavaş uçuş: 31,2 · Uçuş sayı: 2",
  );

  await flyTo(2.6, 0.05);
  expect((await lines(visit)).at(-1)).toBe(
    "Ən yavaş uçuş: 31,2 · Uçuş sayı: 2",
  );

  // After a change of quality everything starts again.
  await visit.set({ frameTime: at(27) });
  await visit.passUntil(
    () => document.documentElement.dataset.level === "low",
    100,
  );
  await visit.pass(1000);
  expect(await lines(visit)).toEqual([
    "3D işləyir · Keyfiyyət: aşağı",
    expect.stringMatching(/^Saniyədə 2[67] kadr · Ortalama: (27,0|26,9)$/),
    "Ən yavaş uçuş: – · Uçuş sayı: 0",
  ]);

  // Too slow in the end: the last numbers stay.
  await visit.set({ frameTime: at(20) });
  await visit.passUntil(() => document.documentElement.dataset.reason, 100);
  await visit.pass(1000);
  const last = await lines(visit);
  expect(last.slice(0, 3)).toEqual([
    "3D yoxdur",
    "Səbəb: 3D yavaş işlədi",
    "Son ölçü · Keyfiyyət: aşağı",
  ]);
  expect(last).toHaveLength(5);
});

test.describe("the 3D never ran: the reason, no quality and no number", () => {
  const blocked = (page) => page.route("**/scene.js", (route) => route.abort());
  for (const [name, options, reason] of [
    ["reduced motion", { reducedMotion: true }, "hərəkət telefonda azaldılıb"],
    ["software rendering", { graphicsCard: null }, "3D qrafika işləmir"],
    ["blocked", { before: blocked }, "3D faylı yüklənmədi"],
    ["too late", { before: heldScene().hold }, "3D gec yükləndi"],
    [
      "stopped while loading",
      { before: heldScene().hold, stop: true },
      "hərəkəti siz dayandırdınız",
    ],
  ]) {
    test(name, async ({ open, address }) => {
      const { stop, ...rest } = options;
      const visit = await open({
        ...rest,
        at: address.phoneTest,
        size: { width: 320, height: 520 },
      });
      if (stop) await visit.stopControl.click();
      await visit.passUntil(() => document.documentElement.dataset.reason, 500);
      expect(await lines(visit)).toEqual(["3D başlamadı", `Səbəb: ${reason}`]);
      await expectRoom(visit, 44);
    });
  }
});

test("no visitor ever gets it", async ({ open, address }) => {
  const visit = await open();
  await visit.arrive();
  await visit.pass(2000);
  await expect(strip(visit)).toHaveCount(0);
  await expect(visit.page.getByText(/3D/)).toHaveCount(0);
  expect((await fetch(new URL("status-line.js", address.own))).status).toBe(
    404,
  );
});
