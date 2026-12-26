import assert from "node:assert/strict";
import { test } from "node:test";
import { stopsOf } from "../../src/app/view.js";

const it = { top: 9, height: 1, inFlight: false, isStop: true };
const begin = { top: 10, height: 0.5, inFlight: false, isStop: false };
const contact = { top: 11.75, height: 1.2, inFlight: false, isStop: true };

test("US-12: the camera rests at IT until where to start has ended", () => {
  const idea = { top: 11, height: 0.4, inFlight: true, isStop: false };
  assert.deepEqual(stopsOf([it, begin, idea, contact]), [
    { top: 9, height: 1.5 },
    { top: 11.75, height: 1.2 },
  ]);
});

test("before the climb the idea lengthens the stop as well", () => {
  const idea = { top: 10.5, height: 0.4, inFlight: false, isStop: false };
  const [stop] = stopsOf([it, begin, idea, { ...contact, top: 12.15 }]);
  assert.equal(stop.top, 9);
  assert.ok(Math.abs(stop.height - 1.9) < 1e-9);
});
