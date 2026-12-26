/** The header beside a scrollbar: I-88. */
import { expect, testWithScrollbar as test } from "./support/visit.js";

for (const path of ["", "en.html", "ru.html"]) {
  test(`US-06/AC-3: one header row at 600 px with a scrollbar, ${path || "az"}`, async ({
    open,
  }) => {
    const visit = await open({
      path,
      size: { width: 600, height: 499 },
      reducedMotion: true,
      // A number of the widest digits.
      settings: { telefon: "+994 60 600 00 00" },
    });
    const { scrollbar, rows, gap } = await visit.page.evaluate(() => {
      const box = (name) =>
        document.querySelector(name).getBoundingClientRect();
      const parts = [".header-logo", ".header .action", ".languages"].map(box);
      const sorted = parts.toSorted((a, b) => a.left - b.left);
      return {
        scrollbar: innerWidth - document.documentElement.clientWidth,
        rows: parts.map(({ top, bottom }) => (top + bottom) / 2),
        gap: Math.min(
          ...sorted.slice(1).map((part, i) => part.left - sorted[i].right),
        ),
      };
    });
    expect(scrollbar, "this browser shows a scrollbar").toBeGreaterThan(5);
    expect(Math.max(...rows) - Math.min(...rows)).toBeLessThan(10);
    expect(gap).toBeGreaterThanOrEqual(8);
  });
}
