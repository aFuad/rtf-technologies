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
  const aims = play(repeat(120, [30, 100]));
  assert.ok(aims.at(-1) > 2000);
  const rest = aims.filter((aim) => aim === 2000).length * 30;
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

test("slow and even turns are never held", () => {
  for (const turn of [
    [10, 2],
    [10, 6],
    [10, 15],
    [80, 100],
    [150, 100],
  ]) {
    const [gap, size] = turn;
    const count = Math.ceil(3500 / size);
    const aims = play(repeat(count, turn));
    assert.ok(
      Math.abs(aims.at(-1) - count * size) < 1,
      `${gap} ms, ${size} px`,
    );
  }
});

test("a push that slows down and then goes on evenly is let go", () => {
  for (const [fast, slow, times] of [
    [[10, 12], [10, 10], 20],
    [[10, 40], [10, 10], 40],
    [[80, 100], [150, 100], 18],
    [[16, 15], [16, 8], 20],
  ]) {
    const aims = play([...repeat(times, fast), ...repeat(400, slow)], {
      from: 1500,
    });
    const stood = aims.filter((aim) => aim === 2000).length * slow[0];
    assert.ok(aims.at(-1) > 2500, `${fast} then ${slow}: ${aims.at(-1)}`);
    assert.ok(stood <= 1700, `${fast} then ${slow}: ${stood} ms`);
  }
});

/** Turns of a free wheel that comes to rest in so many ms. */
function spin(length, firstGap) {
  const turns = [];
  for (let time = 0; ;) {
    const gap = firstGap / (1 - time / length);
    if (!(gap > 0 && gap < 600)) return turns;
    turns.push([gap, 100]);
    time += gap;
  }
}

test("a long spin of a free wheel ends at the next text", () => {
  for (const length of [1500, 3000, 5000]) {
    for (const gap of [12, 25]) {
      const at = play(spin(length, gap), { from: 500 }).at(-1);
      // The very last turn may come so late that it looks like a new one.
      assert.ok(at === 2000 || at === 2100, `${length}, ${gap} ms: ${at}`);
    }
  }
});

test("the last, equal pixels of a touchpad do not leave the text", () => {
  for (const share of [0.97, 0.98, 0.986]) {
    const turns = [];
    for (let size = 150; size >= 0.5; size *= share) {
      turns.push([10, Math.round(size)]);
    }
    assert.equal(play(turns).at(-1), 2000, `${share}`);
  }
});

test("a push that comes to a pixel before a text does not skip it", () => {
  assert.equal(play([[10, 100], ...rollsOut(99)], { from: 1899 }).at(-1), 2000);
});

test("turns that a stall passes on as one are no new push", () => {
  const turns = rollsOut(120, 0.97, 150);
  const lost = turns.splice(40, 25);
  const size = lost.reduce((sum, turn) => sum + turn[1], 0);
  turns.splice(40, 0, [250, size]);
  assert.equal(play(turns, { from: 500 }).at(-1), 2000);
});
