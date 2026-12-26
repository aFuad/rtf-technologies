import assert from "node:assert/strict";
import { test } from "node:test";
import { setTimeout as wait } from "node:timers/promises";
import { visibleSoFar, visibleTimeout } from "../../src/app/visible-time.js";

/** As much of a document as the limit needs. */
class Page extends EventTarget {
  hidden = false;
  show(visible) {
    this.hidden = !visible;
    this.dispatchEvent(new Event("visibilitychange"));
  }
}

function limit(length, page) {
  const seen = { ended: 0 };
  seen.cancel = visibleTimeout(length, () => seen.ended++, page);
  return seen;
}

test("on a visible page the limit is as long as it says, and ends once", async () => {
  const page = new Page();
  const seen = limit(100, page);
  await wait(40);
  assert.equal(seen.ended, 0);
  await wait(120);
  assert.equal(seen.ended, 1);
  page.show(false);
  page.show(true);
  await wait(50);
  assert.equal(seen.ended, 1);
});

test("a page opened in a hidden tab has its whole limit left", async () => {
  const page = new Page();
  page.hidden = true;
  const seen = limit(100, page);
  await wait(200);
  assert.equal(seen.ended, 0);
  page.show(true);
  await wait(40);
  assert.equal(seen.ended, 0);
  await wait(120);
  assert.equal(seen.ended, 1);
});

test("visible stretches add up", async () => {
  const page = new Page();
  const seen = limit(200, page);
  await wait(120);
  page.show(false);
  await wait(250);
  assert.equal(seen.ended, 0);
  page.show(true);
  await wait(20);
  assert.equal(seen.ended, 0);
  await wait(130);
  assert.equal(seen.ended, 1, "without the first stretch it would still run");
});

test("a cancelled limit never ends", async () => {
  const page = new Page();
  const seen = limit(50, page);
  seen.cancel();
  page.show(false);
  page.show(true);
  await wait(120);
  assert.equal(seen.ended, 0);
});

test("the time before the script counts only where it was visible", () => {
  const at = (name, startTime) => ({ name, startTime });
  assert.equal(visibleSoFar(900, false, [at("visible", 0)]), 900);
  assert.equal(
    visibleSoFar(15000, false, [at("hidden", 0), at("visible", 14000)]),
    1000,
  );
  assert.equal(
    visibleSoFar(5000, true, [at("visible", 0), at("hidden", 2000)]),
    2000,
  );
  // Browsers that keep no such list.
  assert.equal(visibleSoFar(900, false, []), 900);
  assert.equal(visibleSoFar(900, true, []), 0);
});
