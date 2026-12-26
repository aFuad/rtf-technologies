import assert from "node:assert/strict";
import { test } from "node:test";
import { createSpeedWatch, levelBelow } from "../../src/scene/quality.js";

/**
 * Plays frames of one speed and returns the first thing that must happen.
 * @param {ReturnType<typeof createSpeedWatch>} watch
 */
function run(watch, rate, seconds, positionAt = () => 0, fades = 0) {
  const count = Math.round(seconds * rate);
  for (let index = 1; index <= count; index++) {
    const verdict = watch.frame(1000 / rate, positionAt(index / count), fades);
    if (verdict) return verdict;
  }
  return undefined;
}
const flight = (part) => (part < 0.01 ? 0 : Math.min(1, part * 1.01));

test("the levels go down one by one", () => {
  assert.equal(levelBelow("high"), "medium");
  assert.equal(levelBelow("medium"), "low");
  assert.equal(levelBelow("low"), undefined);
});

test("a steady 27 steps down, a steady 28 or 30 does not", () => {
  assert.equal(run(createSpeedWatch("medium"), 27, 10), "lower");
  assert.equal(run(createSpeedWatch("high"), 28.01, 30), undefined);
  assert.equal(run(createSpeedWatch("high"), 29.97, 30), undefined);
});

test("at the lowest level only under 25 gives way to the still version", () => {
  assert.equal(run(createSpeedWatch("low"), 25.1, 30), undefined);
  assert.equal(run(createSpeedWatch("low"), 24, 10), "still");
});

test("nothing is decided before three seconds, after an ignored first one", () => {
  assert.equal(run(createSpeedWatch("high"), 10, 3.9), undefined);
  assert.equal(run(createSpeedWatch("high"), 10, 4.2), "lower");
});

test("one long pause does not lead to the still version", () => {
  const watch = createSpeedWatch("low");
  run(watch, 60, 5);
  assert.equal(watch.frame(4000, 0, 0), undefined);
  assert.equal(run(watch, 60, 5), undefined);
});

test("a slow flight steps down although the seconds around it were quick", () => {
  const watch = createSpeedWatch("high");
  run(watch, 60, 5);
  assert.equal(run(watch, 26, 1.3, flight), "lower");
});

test("a slow flight at the lowest level keeps the 3D", () => {
  const watch = createSpeedWatch("low");
  run(watch, 60, 5);
  assert.equal(run(watch, 20, 1.3, flight), undefined);
  assert.equal(watch.numbers.flights, 1);
});

test("only flights to their end, without a fade, of a second or more count", () => {
  const watch = createSpeedWatch("high");
  run(watch, 60, 2);
  run(watch, 60, 0.8, flight); // too short
  run(watch, 60, 2, (part) => 1 - Math.sin(part * Math.PI) * 0.4); // back again
  assert.equal(watch.numbers.flights, 0);
  run(watch, 60, 1, (part) => 1 - part * 0.5);
  run(watch, 60, 1, (part) => 0.5 - part * 0.5, 1); // faded on the way
  assert.equal(watch.numbers.flights, 0);
  run(watch, 40, 2, flight, 1);
  assert.equal(watch.numbers.flights, 1);
  assert.ok(Math.abs(watch.numbers.lowestFlight - 40) < 1e-6);
  run(watch, 50, 2, (part) => 1 - flight(part), 1);
  assert.equal(watch.numbers.flights, 2);
  assert.ok(Math.abs(watch.numbers.lowestFlight - 40) < 1e-6);
});

test("the numbers are in real time and begin again with a new level", () => {
  const watch = createSpeedWatch("high");
  assert.deepEqual(watch.numbers, {
    now: 0,
    average: 0,
    lowestFlight: 0,
    flights: 0,
  });
  run(watch, 50, 2);
  watch.frame(1000, 0, 0); // counted in full
  assert.ok(Math.abs(watch.numbers.average - 101 / 3) < 1e-6);
  watch.levelChanged("medium");
  assert.equal(watch.numbers.average, 0);
  run(watch, 40, 3);
  assert.ok(Math.abs(watch.numbers.now - 40) < 1e-6);
  assert.ok(Math.abs(watch.numbers.average - 40) < 1e-6);
});

test("frames at the level above do not count for the lower one", () => {
  const watch = createSpeedWatch("medium");
  assert.equal(run(watch, 20, 5), "lower");
  watch.levelChanged("low");
  assert.equal(run(watch, 20, 2.9), undefined);
  assert.equal(run(watch, 20, 0.2), "still");
});

/** Steady frames with a pause at each of these times, all in seconds. */
function runWithPauses(level, rate, seconds, pauses, pause) {
  const watch = createSpeedWatch(level);
  const left = [...pauses];
  let time = 0;
  while (time < seconds) {
    const paused = time >= left[0];
    if (paused) left.shift();
    const length = paused ? pause : 1 / rate;
    time += length;
    const verdict = watch.frame(length * 1000, 0, 0);
    if (verdict) return verdict;
  }
  return undefined;
}

test("one pause at any time takes nothing from a device above the limit", () => {
  for (const pause of [0.101, 0.16, 0.3, 2, 5]) {
    for (const at of [0.5, 1.1, 2.5, 6, 6.013]) {
      for (const rate of [25.5, 26, 27]) {
        const verdict = runWithPauses("low", rate, 30, [at], pause);
        assert.equal(verdict, undefined, `low, ${rate}, ${pause} s at ${at}`);
      }
      for (const level of ["medium", "high"]) {
        const verdict = runWithPauses(level, 30, 30, [at], pause);
        assert.equal(verdict, undefined, `${level}, ${pause} s at ${at}`);
      }
    }
  }
});

test("a pause does not hide that a device is too slow", () => {
  for (const pause of [0.3, 2]) {
    assert.equal(runWithPauses("low", 24.5, 10, [2], pause), "still");
    assert.equal(runWithPauses("medium", 27.5, 10, [2], pause), "lower");
  }
});

test("a second pause within 10 seconds counts, a later one does not", () => {
  assert.equal(runWithPauses("low", 26, 40, [5, 14], 0.3), "still");
  assert.equal(runWithPauses("medium", 30, 40, [5, 14], 0.3), "lower");
  assert.equal(runWithPauses("low", 26, 60, [5, 17, 29, 41], 0.3), undefined);
  assert.equal(
    runWithPauses("medium", 30, 60, [5, 17, 29, 41], 0.3),
    undefined,
  );
  // The 10 seconds begin again with a pause that did count.
  assert.equal(runWithPauses("low", 27, 60, [5, 14, 23, 32], 0.3), undefined);
});

test("the 10 seconds run from the end of one pause to the end of the next", () => {
  const verdictAfter = (seconds) => {
    const watch = createSpeedWatch("low");
    run(watch, 25, 5);
    watch.frame(2000, 0, 0);
    run(watch, 25, seconds - 0.3);
    watch.frame(300, 0, 0);
    return run(watch, 25.2, 4);
  };
  assert.equal(verdictAfter(9.9), "still");
  assert.equal(verdictAfter(10.1), undefined);
});

test("a pause in the first second is not remembered", () => {
  assert.equal(runWithPauses("low", 26, 30, [0.5, 6], 0.3), undefined);
  assert.equal(runWithPauses("medium", 30, 30, [0.5, 6], 0.3), undefined);
});

test("a new level forgets the pauses", () => {
  const watch = createSpeedWatch("medium");
  run(watch, 30, 5);
  assert.equal(watch.frame(300, 0, 0), undefined);
  watch.levelChanged("low");
  run(watch, 26, 1);
  assert.equal(watch.frame(300, 0, 0), undefined);
  assert.equal(run(watch, 26, 10), undefined);
});

/** A flight of `count` frames with pauses before it and in its middle. */
function fly(rate, count, { before = 0, within = 0 }) {
  const watch = createSpeedWatch("high");
  run(watch, 60, 5);
  if (before) watch.frame(before, 0, 0);
  run(watch, 60, 4);
  for (let index = 1; index <= count; index++) {
    const middle = index === Math.round(count / 2);
    const ms = middle && within ? within : 1000 / rate;
    const verdict = watch.frame(ms, index / count, 0);
    if (verdict) return verdict;
  }
  return watch.numbers.flights;
}

test("a flight leaves out one pause, and counts a repeated one", () => {
  assert.equal(fly(30, 40, { within: 300 }), 1);
  assert.equal(fly(30, 40, { within: 2000 }), 1);
  assert.equal(fly(30, 40, { before: 300, within: 300 }), "lower");
  assert.equal(fly(26, 40, { within: 300 }), "lower");
  // Without its pause this one is shorter than a second.
  assert.equal(fly(26, 20, { within: 2000 }), 0);
});

test("a flight that rests in the middle for ten minutes is still one flight", () => {
  const watch = createSpeedWatch("high");
  run(watch, 60, 5);
  watch.frame(1000 / 60, 0.5, 0);
  assert.equal(
    run(watch, 60, 600, () => 0.5),
    undefined,
  );
  watch.frame(1000 / 60, 1, 0);
  assert.equal(watch.numbers.flights, 1);
  assert.ok(Math.abs(watch.numbers.lowestFlight - 60) < 1e-6);
});
