import assert from "node:assert/strict";
import { test } from "node:test";
import {
  createPresses,
  ignoreHeldEnter,
  SHORTEST_STOP,
  stopsOf,
} from "../../src/app/view.js";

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

/** The control, with a clock: what the picture was told, and when. */
function control(t) {
  t.mock.timers.enable({ apis: ["setTimeout"] });
  let time = 0;
  const told = [];
  const press = createPresses(
    (stopped) => told.push({ time, stopped }),
    () => press(),
  );
  const pass = (ms) => {
    for (let i = 0; i < ms; i++) {
      time++;
      t.mock.timers.tick(1);
    }
  };
  return { told, press, pass };
}

test("a stop works at once, a resume soon after it waits", (t) => {
  const { told, press, pass } = control(t);
  press();
  assert.deepEqual(told, [{ time: 0, stopped: true }]);
  pass(100);
  press();
  assert.equal(told.length, 1);
  pass(SHORTEST_STOP);
  assert.deepEqual(told[1], { time: SHORTEST_STOP, stopped: false });
  // Just resumed: the next stop works at once all the same.
  press();
  assert.equal(told.at(-1).stopped, true);
  pass(SHORTEST_STOP);
  press();
  assert.equal(told.at(-1).stopped, false, "later, a resume does not wait");
});

test("however quick the presses, the last counts, with few stops a second", (t) => {
  for (const every of [1, 33, 80, 125, 170, 250, 400, 600]) {
    for (const presses of [2, 3, 10, 11, 40, 41]) {
      const { told, press, pass } = control(t);
      for (let i = 0; i < presses; i++) {
        press();
        pass(every);
      }
      pass(SHORTEST_STOP);
      const message = `${presses} presses every ${every} ms`;
      assert.equal(told.at(-1).stopped, presses % 2 === 1, message);
      const stops = told.filter(({ stopped }) => stopped);
      stops.forEach(({ time }, i) => {
        if (i) assert.ok(time - stops[i - 1].time >= SHORTEST_STOP, message);
      });
      t.mock.timers.reset();
    }
  }
});

test("a held Enter key is one press; other keys do what they always do", () => {
  const isIgnored = (key, repeat) => {
    let ignored = false;
    ignoreHeldEnter({ key, repeat, preventDefault: () => (ignored = true) });
    return ignored;
  };
  assert.equal(isIgnored("Enter", false), false);
  assert.equal(isIgnored("Enter", true), true);
  // Space clicks once, on release. The arrows scroll the page.
  assert.equal(isIgnored(" ", true), false);
  assert.equal(isIgnored("ArrowDown", true), false);
});
