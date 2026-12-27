import assert from "node:assert/strict";
import { test } from "node:test";
import {
  createPush,
  FASTEST,
  flickSpeed,
  passesText,
  restsOf,
} from "../../src/app/text-stops.js";
import { createJourney } from "../../src/scene/journey.js";
import { progressAt } from "../../src/stops.js";
import { calculatePace } from "../../tools/pace.mjs";

const RESTS = [0, 2000, 3800, 5200, 6800, 9000];

/** Plays turns of a wheel, `[gap in ms, delta]`, and returns every aim. */
function play(turns, { from = 0, push = createPush(), start = 1000 } = {}) {
  let aim = from;
  let time = start;
  return turns.map(([gap, delta]) => {
    time += gap;
    aim = push.turn(delta, time, aim, RESTS);
    return aim;
  });
}
const repeat = (count, turn) => Array(count).fill(turn);

/** A touchpad after the fingers have left it: ever smaller, every 10 ms. */
const rollsOut = (first, share = 0.985, count = 250) =>
  Array.from({ length: count }, (_, i) => [
    10,
    Math.sign(first) * Math.max(1, Math.abs(first) * share ** i),
  ]);

test("a hard push of the touchpad ends at the next text, both ways", () => {
  assert.equal(play(rollsOut(150)).at(-1), 2000);
  assert.equal(play(rollsOut(-150), { from: 6800 }).at(-1), 5200);
});

test("a busy computer that hears of the push late does not break it", () => {
  const turns = rollsOut(150).map(([gap, size], i) => [
    i % 20 ? gap : 300,
    size,
  ]);
  assert.equal(play(turns).at(-1), 2000);
});

test("a free wheel that rolls out ends there too, to its last turn", () => {
  const turns = [];
  for (let gap = 12; gap < 600; gap *= 1.06) turns.push([gap, 100]);
  assert.ok(turns.length * 100 > 5200);
  assert.equal(play(turns).at(-1), 2000);
});

test("a second push goes on to the text after it, also while it rolls out", () => {
  const push = createPush();
  const [first] = [play(rollsOut(150, 0.985, 200), { push }).at(-1)];
  assert.equal(first, 2000);
  const next = play(rollsOut(150), { from: first, push, start: 3010 });
  assert.equal(next.at(-1), 3800);
});

test("turn by turn nothing is held: it goes on after each text", () => {
  for (const gap of [180, 250, 400]) {
    const aims = play(repeat(60, [gap, 100]));
    assert.ok(aims.at(-1) >= 5700, `${gap}: ${aims.at(-1)}`);
    assert.ok(aims.includes(2000));
  }
});

test("a wheel that is turned on and on goes on after a moment", () => {
  const aims = play(repeat(70, [80, 100]));
  assert.ok(aims.at(-1) > 2000);
  const rest = aims.filter((aim) => aim === 2000).length * 80;
  assert.ok(rest >= 700 && rest <= 1100, `${rest} ms`);
});

test("turning back works at once, and short ways are left alone", () => {
  const push = createPush();
  play(rollsOut(150, 0.985, 60), { push });
  const [back] = play([[10, -100]], { from: 2000, push, start: 1600 });
  assert.equal(back, 1900);
  assert.deepEqual(play(repeat(3, [20, 100])), [100, 200, 300]);
});

test("rests: each section, the middle of one in a flight, the end of a high one", () => {
  const sections = [
    { top: 0, height: 1 },
    { top: 2.5, height: 1 },
    { top: 3.5, height: 1.5 },
    { top: 5.5, height: 0.5, inFlight: true },
    { top: 7, height: 1 },
  ];
  assert.deepEqual(restsOf(sections, 6.9), [0, 2.5, 3.5, 4, 5.25, 6.9]);
});

test("only a flick that would pass a text is caught", () => {
  const flick = [
    { time: 0, y: 700 },
    { time: 50, y: 400 },
  ];
  assert.equal(flickSpeed(flick), 6000);
  assert.equal(flickSpeed([{ time: 0, y: 700 }]), 0);
  assert.equal(passesText(500, 6000, RESTS), true);
  assert.equal(passesText(500, 1000, RESTS), false);
  assert.equal(passesText(2000, 1000, RESTS), false);
  assert.equal(passesText(2000, -6000, RESTS), true);
  assert.equal(passesText(9000, 6000, RESTS), false);
});

test("the way to the next text is flown, never dark, also after a stall", () => {
  const tables = calculatePace();
  const tops = [0, 2.5, 4.75, 6.5, 8.5, 11.49];
  const places = tops.map((top, i) => ({ top, height: i === 4 ? 1.75 : 1 }));
  const scroll = (windows) => ({
    windows,
    progress: progressAt(windows, places),
  });
  for (const kind of ["desktop", "phone"]) {
    for (const [from, to] of tops.slice(1).flatMap((top, i) => [
      [tops[i], top],
      [top, tops[i]],
    ])) {
      for (const stall of [undefined, 0.3, 0.6, 0.9]) {
        const journey = createJourney(tables);
        journey.viewChanged({ kind }, scroll(from), true);
        journey.place(scroll(from));
        const seconds = Math.abs(to - from) / FASTEST;
        for (let time = 0, stalled = false; time < seconds + 3;) {
          const long = !stalled && time > stall;
          stalled ||= long;
          const step = long ? 0.47 : 1 / 60;
          // The page takes no long step after a stall either.
          time += Math.min(step, 0.05);
          const part = Math.min(1, time / seconds);
          journey.step(scroll(from + (to - from) * part), step);
          const at = `${kind}, ${from} to ${to}, stall at ${stall}`;
          assert.equal(journey.opacity, 1, at);
        }
        assert.equal(journey.position, tops.indexOf(to));
      }
    }
  }
});
