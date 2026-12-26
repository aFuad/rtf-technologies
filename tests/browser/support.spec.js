/** The tests' own frames behave like a browser's, where the page may rely on it. */
import { expect, test } from "./support/visit.js";

test("a callback cancelled earlier in the same frame does not run", async ({
  open,
}) => {
  const visit = await open();
  await visit.page.evaluate(() => {
    window.ran = [];
    let second;
    requestAnimationFrame(() => {
      ran.push("first");
      cancelAnimationFrame(second);
    });
    second = requestAnimationFrame(() => ran.push("second"));
    requestAnimationFrame(() => ran.push("third"));
  });
  await visit.pass(100);
  expect(await visit.page.evaluate(() => ran)).toEqual(["first", "third"]);
});
