/** The picture itself. Only these tests let the graphics chip draw. */
import { markOutline } from "../../src/logo/mark.js";
import {
  DESKTOP,
  PHONE,
  expect,
  stillPictures,
  testWithScrollbar as test,
} from "./support/visit.js";

/** Brighter than the glow around the city, darker than outline and shoreline. */
const LIT = 30;

/**
 * The first and last lit pixel in each row, or in each column.
 * @returns {([number, number] | undefined)[]}
 */
function edgesOf({ data, info }, columns = false) {
  const { width, height, channels } = info;
  const isLit = (x, y) => {
    const start = (y * width + x) * channels;
    return Math.max(...data.subarray(start, start + 3)) >= LIT;
  };
  return Array.from({ length: columns ? width : height }, (_, line) => {
    let first;
    let last;
    for (let i = 0; i < (columns ? height : width); i++) {
      if (!(columns ? isLit(line, i) : isLit(i, line))) continue;
      first ??= i;
      last = i;
    }
    return first === undefined ? undefined : [first, last];
  });
}

/**
 * How far the edges in `actual` lie outside those in `expected`, for the first
 * and for the last pixels. The first and last lines are left out: there the
 * logo covers its pixels only partly.
 */
function outside(expected, actual) {
  const lines = expected.flatMap((edge, i) => (edge ? [i] : [])).slice(3, -3);
  return [
    lines.map((i) => expected[i][0] - (actual[i]?.[0] ?? Infinity)),
    lines.map((i) => (actual[i]?.[1] ?? -Infinity) - expected[i][1]),
  ];
}

const brightest = (pixel) => Math.max(...pixel);

/**
 * The share of pixels that pass a test, in the whole picture or only where
 * `mask` is lit.
 */
function shareOf({ data, info }, test, mask) {
  const { channels } = info;
  let all = 0;
  let passed = 0;
  for (let i = 0; i < data.length; i += channels) {
    if (mask && brightest(mask.data.subarray(i, i + 3)) < LIT) continue;
    all++;
    if (test(data.subarray(i, i + 3), i)) passed++;
  }
  return passed / all;
}

/** At rest the lights come back up within 2 s (motion.md, section 3). */
async function lightsUp(visit) {
  await visit.pass(2500);
  expect((await visit.state()).dimmed).toBe(0);
}

const middle = (values) => values.toSorted((a, b) => a - b)[values.length >> 1];

for (const [width, height] of [
  [1280, 800],
  [1000, 800],
  [600, 490],
  [390, 844],
]) {
  test(`the 3D lies on the outline that it replaces, ${width} x ${height}`, async ({
    open,
  }) => {
    const visit = await open({ size: { width, height } });
    const scrollbar = await visit.page.evaluate(
      () => innerWidth - document.documentElement.clientWidth,
    );
    expect(scrollbar, "this browser shows a scrollbar").toBeGreaterThan(5);
    const clip = { x: 0, y: 0, width: width - scrollbar, height };
    await visit.showOnly(".picture");
    const outline = await visit.pixels(clip);
    await visit.showOnly(".scene");
    await visit.set({ drawing: true });
    await visit.arrive();
    const city = await visit.pixels(clip);

    // Dark roofs between lit streets. Without buildings the land is one plate.
    const roofs = shareOf(city, (pixel) => brightest(pixel) < 50, outline);
    expect(roofs, "buildings").toBeGreaterThan(0.15);

    const [left, right] = outside(edgesOf(outline), edgesOf(city));
    const [top] = outside(edgesOf(outline, true), edgesOf(city, true));
    expect(left.length).toBeGreaterThan(150);
    // The shoreline is a thin line around the logo.
    for (const [side, values] of Object.entries({ left, right, top })) {
      expect(middle(values), side).toBeGreaterThanOrEqual(0);
      expect(middle(values), side).toBeLessThanOrEqual(2);
    }
  });
}

test("US-04/AC-8: from straight above, the city is the Founder's logo", async ({
  open,
}) => {
  const size = { width: 900, height: 880 };
  const visit = await open({ size });
  await visit.arrive();
  await visit.showOnly(".scene");
  await visit.page.evaluate(() => {
    sceneAccess.scene.pause();
    control.drawing = true;
    sceneAccess.scene.inspect.draw({ position: 0, time: 0, camera: "above" });
  });
  const canvas = await visit.page.locator("canvas").boundingBox();
  // 110 units along the shorter side, the middle of the plan in the middle.
  const scale = Math.min(canvas.width, canvas.height) / 110;
  const outline = markOutline(64).map(([x, y]) => [
    canvas.width / 2 + (x - 50) * scale,
    canvas.height / 2 - (y - 50) * scale,
  ]);
  const expected = Array.from({ length: canvas.height }, (_, row) => {
    const y = row + 0.5;
    const crossings = outline.flatMap(([ax, ay], i) => {
      const [bx, by] = outline[(i + 1) % outline.length];
      return ay > y === by > y ? [] : [ax + ((y - ay) / (by - ay)) * (bx - ax)];
    });
    return crossings.length
      ? [Math.min(...crossings), Math.max(...crossings) - 1]
      : undefined;
  });
  const apart = outside(expected, edgesOf(await visit.pixels(canvas))).flat();
  expect(apart.length).toBeGreaterThan(1000);
  // One pixel of the Founder's picture is 2 units.
  expect(Math.max(...apart.map(Math.abs)) / scale).toBeLessThan(2);
});

for (const [name, size] of [
  ["computer", DESKTOP],
  ["phone", PHONE],
]) {
  test(`the descent ends at the web place, on a ${name}`, async ({ open }) => {
    const visit = await open({ size });
    await visit.arrive();
    await visit.showOnly(".scene");
    const paperAt = async (section) => {
      await visit.scrollTo(section);
      await lightsUp(visit);
      await visit.set({ drawing: true });
      await visit.pass(20);
      await visit.set({ drawing: false });
      // The page and the phone are of light paper, and nothing else is.
      return shareOf(
        await visit.pixels({ x: 0, y: 0, ...size }),
        (pixel) => Math.min(...pixel) > 150,
      );
    };
    // Light trails and the avenue give 2% at the opening, the place itself 10%.
    expect(await paperAt("opening")).toBeLessThan(0.04);
    expect(await paperAt("web")).toBeGreaterThan(0.06);
  });
}

test("the traffic moves at rest, and nothing else does", async ({ open }) => {
  const visit = await open();
  await visit.arrive();
  await visit.showOnly(".scene");
  await visit.pass(2000);
  const takePicture = async () => {
    await visit.set({ drawing: true });
    await visit.pass(20);
    await visit.set({ drawing: false });
    return visit.pixels({ x: 0, y: 0, ...DESKTOP });
  };
  const before = await takePicture();
  await visit.pass(1000);
  const after = await takePicture();
  const movedIn = (side) =>
    shareOf(after, (pixel, i) => {
      const x = (i / after.info.channels) % after.info.width;
      return (
        side(x) &&
        pixel.some((value, c) => Math.abs(value - before.data[i + c]) > 30)
      );
    });
  // The avenue begins right of the middle of the window.
  expect(movedIn((x) => x >= 640)).toBeGreaterThan(0.005);
  expect(movedIn((x) => x < 640)).toBe(0);
});

test("without still pictures the frozen picture is the same to the pixel", async ({
  open,
}) => {
  const visit = await open({ before: stillPictures(() => "fails") });
  await visit.arrive();
  await visit.scrollTo(1.2);
  await visit.pass(1500);
  await visit.set({ drawing: true });
  await visit.pass(20);
  await visit.stopControl.click();
  await visit.showOnly(".scene");
  await visit.finishTransitions();
  const first = await visit.page.screenshot();
  await visit.scrollTo("contact");
  await visit.pass(2000);
  const { data: before } = await visit.pixels({ ...DESKTOP, x: 0, y: 0 });
  expect(Math.max(...before.subarray(0, 100_000))).toBeGreaterThan(20);
  await visit.scrollTo(1.2);
  await visit.pass(100);
  expect(first.equals(await visit.page.screenshot())).toBe(true);
});

/** Contrast of the page's text colour with a ground, as WCAG calculates it. */
function contrast(text, ground) {
  const brightness = (color) => {
    const [r, g, b] = [...color].map((value) => {
      const part = value / 255;
      return part <= 0.04045 ? part / 12.92 : ((part + 0.055) / 1.055) ** 2.4;
    });
    return 0.2126 * r + 0.7152 * g + 0.0722 * b;
  };
  return (brightness(text) + 0.05) / (brightness(ground) + 0.05);
}

for (const [name, size] of [
  ["computer", DESKTOP],
  ["phone", PHONE],
]) {
  test(`US-04/AC-4: text is readable on the moving city, on a ${name}`, async ({
    open,
  }) => {
    test.slow(); // a picture at 21 places
    const visit = await open({ size });
    await visit.arrive();
    await visit.style("main .text * { color: transparent !important }");
    let measured = 0;
    const { length } = await visit.place();
    const services = [4.2, 5.2, 6.2, 7.2, 8.2, 9, 9.4, 9.8, 10.2, 10.6];
    for (const windows of [
      ...[0, 0.2, 0.4, 0.6, 1.8, 2, 2.3, 2.5, 2.8, 3.1],
      ...services,
      length - 1,
    ]) {
      await visit.scrollTo(windows);
      // The brightest picture that stands behind the text.
      await lightsUp(visit);
      await visit.set({ drawing: true });
      await visit.pass(20);
      await visit.set({ drawing: false });
      await visit.finishTransitions();
      const lines = await visit.page.evaluate(textLines);
      if (!lines.length) continue;
      const { data, info } = await visit.pixels({ x: 0, y: 0, ...size });
      for (const { left, right, top, bottom } of lines) {
        measured++;
        let brightest = [0, 0, 0];
        for (let y = Math.floor(top); y < bottom; y++) {
          for (let x = Math.floor(left); x < right; x++) {
            const start = (y * info.width + x) * info.channels;
            const pixel = data.subarray(start, start + 3);
            if (pixel[0] + pixel[1] + pixel[2] > sum(brightest)) {
              brightest = [...pixel];
            }
          }
        }
        expect(
          contrast([0xf4, 0xf1, 0xea], brightest),
          `at ${windows}, ${brightest}`,
        ).toBeGreaterThanOrEqual(4.5);
      }
    }
    expect(measured).toBeGreaterThan(50);
  });
}

const sum = ([r, g, b]) => r + g + b;

/** Runs in the page: lines of text wholly in view and under no fixed row. */
function textLines() {
  const top = document.querySelector(".header-row").getBoundingClientRect();
  const bar = document.querySelector(".bar").getBoundingClientRect();
  const lowest = bar.height ? bar.top - 18 : innerHeight;
  return [
    ...document.querySelectorAll(
      ".offer, .more-line, .title, main p, li, dt, dd",
    ),
  ].flatMap((element) => {
    const range = document.createRange();
    range.selectNodeContents(element);
    return [...range.getClientRects()]
      .filter((r) => r.width && r.top > top.bottom + 24 && r.bottom < lowest)
      .map(({ left, right, top: from, bottom }) => ({
        left,
        right,
        top: from,
        bottom,
      }));
  });
}

test("US-10/AC-8: the town's lights lie as pillars on the dark water, on a phone", async ({
  open,
}) => {
  const visit = await open({ size: PHONE });
  await visit.arrive();
  await visit.showOnly(".scene");
  // Open water between the far shore and the roofs. Without light it is even.
  for (const { position, clip, least } of [
    {
      position: 3.8,
      clip: { x: 40, y: 265, width: 110, height: 45 },
      least: 1.35,
    },
    {
      position: 4,
      clip: { x: 275, y: 245, width: 110, height: 50 },
      least: 2,
    },
  ]) {
    await visit.page.evaluate((at) => {
      sceneAccess.scene.pause();
      control.drawing = true;
      sceneAccess.scene.inspect.draw({ position: at, level: "medium" });
    }, position);
    const { data, info } = await visit.pixels(clip);
    const columns = Array.from({ length: info.width }, (_, x) =>
      middle(
        Array.from({ length: info.height }, (_, y) => {
          const start = (y * info.width + x) * info.channels;
          return brightest(data.subarray(start, start + 3));
        }),
      ),
    ).toSorted((a, b) => a - b);
    const bright = columns[Math.floor(columns.length * 0.9)];
    const dark = columns[Math.floor(columns.length * 0.1)];
    expect(bright / dark, `at ${position}`).toBeGreaterThan(least);
  }
});
