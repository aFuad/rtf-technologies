import assert from "node:assert/strict";
import { test } from "node:test";
import { ShaderChunk } from "three";
import { createJourney, createWay, follow } from "../../src/scene/journey.js";
import { LIGHTS_GAP } from "../../src/scene/stage.js";
import { progressAt } from "../../src/stops.js";
import { calculatePace } from "../../tools/pace.mjs";

const TABLES = calculatePace();
/** The trial's page: opening, 1.5 windows of flight, web place. */
const TRIAL = [
  { top: 0, height: 1 },
  { top: 2.5, height: 1 },
];
/** The whole visit, with the longest page: "where to start" holds the camera. */
const WHOLE = [0, 2.5, 4.75, 6.5, 8.5, 11.3].map((top, position) => ({
  top,
  height: position === 4 ? 1.55 : 1,
}));
const RATES = [20, 24, 28, 30, 60];
const DEVICES = {
  computer: { kind: "desktop", limit: 110, way: createWay(TABLES.wide) },
  phone: { kind: "phone", limit: 110, way: createWay(TABLES.tall) },
};

const scrollAt = (windows, places = TRIAL) => ({
  windows,
  progress: progressAt(windows, places),
});

/**
 * Plays a way of scrolling, `input(seconds)` in windows, and returns every frame.
 */
function play(input, seconds, rate, kind = "desktop", places = TRIAL) {
  const journey = createJourney(TABLES);
  journey.viewChanged({ kind }, scrollAt(input(0), places), true);
  journey.place(scrollAt(input(0), places));
  const frames = [];
  for (let index = 1; index <= seconds * rate; index++) {
    const time = index / rate;
    journey.step(scrollAt(input(time), places), 1 / rate);
    const { position, target, speed, opacity, fades } = journey;
    frames.push({ time, position, target, speed, opacity, fades });
  }
  return frames;
}

/** Longest time in which the canvas stays at or below an opacity. */
function longest(frames, rate, isDark) {
  let run = 0;
  let most = 0;
  for (const { opacity } of frames) {
    run = isDark(opacity) ? run + 1 / rate : 0;
    most = Math.max(most, run);
  }
  return most;
}

const between = (value, low, high) => Math.min(high, Math.max(low, value));
const wheel = (notches, every) => (time) =>
  between(Math.floor(time / every), 0, notches) * 0.111;
const flick = (from, way) => (time) => from + way * (1 - Math.exp(-time * 3));
const jump = (from, to) => (time) => (time < 0.2 ? from : to);
const INPUTS = {
  "wheel down": { input: wheel(23, 0.14), ends: 3.22 },
  "slow wheel down": { input: wheel(23, 0.3), ends: 6.9 },
  "flick down": { input: flick(0, 1.3), ends: 3 },
  "hard flick down": { input: flick(0, 2.4), ends: 3 },
  "Page Down": { input: jump(0, 0.9), ends: 0.2 },
  End: { input: jump(0, 3), ends: 0.2 },
  Home: { input: jump(3, 0), ends: 0.2 },
  "flick up": { input: flick(2.5, -2.4), ends: 3 },
};

test("at rest the camera stands exactly at its stops", () => {
  for (const [windows, stop] of [
    [0, 0],
    [2.3, 1],
    [2.5, 1],
    [3.4, 1],
  ]) {
    const frames = play(() => windows, 1, 60);
    assert.equal(frames.at(-1).position, stop);
  }
});

test("follows without overshoot, step back, trembling or excess speed", () => {
  for (const [device, { kind, limit, way }] of Object.entries(DEVICES)) {
    for (const rate of RATES) {
      for (const [name, { input, ends }] of Object.entries(INPUTS)) {
        const where = `${device}, ${rate} a second, ${name}`;
        const frames = play(input, ends + 3, rate, kind);
        const down = input(99) > input(0);
        frames.forEach((frame, index) => {
          const { position, target, speed, fades, opacity } = frame;
          const past = down ? position - target : target - position;
          assert.ok(past < 1e-9, `${where}: past the scroll by ${past}`);
          assert.ok(Math.abs(speed) <= limit + 1e-9, `${where}: ${speed}`);
          const before = frames[index - 1];
          if (!before) return;
          const step = down
            ? position - before.position
            : before.position - position;
          assert.ok(step > -1e-9, `${where}: a step back of ${step}`);
          // Placed only in the dark.
          const degrees = Math.abs(
            way.degreesAt(position) - way.degreesAt(before.position),
          );
          if (opacity > 0.25 && fades === before.fades) {
            assert.ok(degrees <= limit / rate + 1e-6, `${where}: ${degrees}`);
          }
        });
        const last = frames.at(-1);
        assert.equal(last.position, last.target, `${where}: not at rest`);
        assert.equal(last.speed, 0);
        assert.equal(last.opacity, 1);
      }
    }
  }
});

/**
 * A wheel as browsers show it: each notch glides for a tenth of a second.
 * Without that the page would rest between two notches for longer than
 * `VEIL.calm`, which ends the longest flights in a fade.
 */
const smoothWheel = (notches, every) => (time) => {
  let way = 0;
  for (let notch = 1; notch <= notches; notch++) {
    way += between((time - notch * every) / 0.1, 0, 1) * 0.111;
  }
  return way;
};
/** Each later flight, both ways, by wheel, by Page Down and by a jump. */
const LATER = WHOLE.slice(1, -1).flatMap(({ top, height }, index) => {
  const leaves = top + height - 0.2;
  const arrives = WHOLE[index + 2].top;
  const name = `flight ${index + 1}`;
  const notches = Math.ceil((arrives - leaves) / 0.111);
  const down = smoothWheel(notches, 0.14);
  return [
    [`${name}, wheel`, (time) => leaves + down(time), notches * 0.14 + 0.1],
    [`${name}, wheel up`, (time) => arrives - down(time), notches * 0.14 + 0.1],
    [`${name}, Page Down`, jump(leaves, leaves + 0.9), 0.2],
    [`${name}, jump`, jump(leaves, arrives), 0.2],
    [`${name}, jump up`, jump(arrives, leaves), 0.2],
  ];
});
LATER.push(
  ["End", jump(0, 11.3), 0.2],
  ["Home", jump(11.3, 0), 0.2],
  ["three stops at once", jump(2.5, 8.5), 0.2],
);

test("on the later flights too: no overshoot, no excess speed, there in time", () => {
  for (const [device, { kind, limit }] of Object.entries(DEVICES)) {
    for (const rate of RATES) {
      for (const [name, input, ends] of LATER) {
        const where = `${device}, ${rate} a second, ${name}`;
        const frames = play(input, ends + 3, rate, kind, WHOLE);
        const way = Math.sign(input(99) - input(0));
        frames.forEach(({ position, target, speed }, index) => {
          assert.ok((position - target) * way < 1e-9, `${where}: past it`);
          assert.ok(Math.abs(speed) <= limit + 1e-9, `${where}: ${speed}`);
          const step =
            (position - (frames[index - 1]?.position ?? position)) * way;
          assert.ok(step > -1e-9, `${where}: a step back of ${step}`);
        });
        const late = frames.findLast(
          ({ position, target, opacity }) =>
            Math.abs(position - target) > 0.01 || opacity < 1,
        );
        const after = (late?.time ?? 0) + 1 / rate - ends;
        assert.ok(after <= 1, `${where}: ${after} s`);
        assert.equal(frames.at(-1).position, frames.at(-1).target, where);
      }
    }
  }
});

test("at a normal pace every flight is flown, and every jump is a fade", () => {
  for (const { kind } of Object.values(DEVICES)) {
    for (const [name, input, ends] of LATER) {
      const { fades } = play(input, ends + 3, 60, kind, WHOLE).at(-1);
      if (name.includes("wheel")) assert.equal(fades, 0, name);
      if (/jump|End|Home|three/.test(name)) assert.equal(fades, 1, name);
    }
  }
});

test("follows without overshoot also with the closest value to feel", () => {
  for (const rate of RATES) {
    let camera = { at: 0, speed: 0 };
    for (let index = 0; index < rate * 3; index++) {
      const before = camera.at;
      camera = follow(camera, 30, { follow: 24, limit: 75 }, 1 / rate);
      assert.ok(camera.at >= before && camera.at <= 30);
    }
    assert.deepEqual(camera, { at: 30, speed: 0 });
  }
});

test("turning back in mid-flight never passes the scroll", () => {
  for (const rate of RATES) {
    const input = (time) => between(time < 1 ? time * 1.4 : 2.8 - time * 1.4, 0, 3); // prettier-ignore
    const frames = play(input, 4, rate);
    let side = 0;
    for (const { position, target } of frames) {
      const now = Math.sign(position - target);
      // Behind on the way down, then behind on the way up, and no swinging.
      if (now && now !== side) {
        assert.ok(now > side || side === 0, `swings at ${position}`);
        side = now;
      }
    }
    assert.equal(frames.at(-1).position, 0);
  }
});

test("the 3D is in place within a second of the last scroll", () => {
  for (const [device, { kind }] of Object.entries(DEVICES)) {
    for (const rate of RATES) {
      for (const [name, { input, ends }] of Object.entries(INPUTS)) {
        if (name.includes("flick")) continue; // no clear end; see below
        const frames = play(input, ends + 3, rate, kind);
        const late = frames.findLast(
          ({ position, target, opacity }) =>
            Math.abs(position - target) > 0.01 || opacity < 1,
        );
        const after = (late?.time ?? 0) + 1 / rate - ends;
        assert.ok(after <= 1, `${device}, ${rate}, ${name}: ${after} s`);
      }
    }
  }
});

test("a brisk scroll through the whole visit is flown, without a fade", () => {
  for (const { kind } of Object.values(DEVICES)) {
    for (const speed of [1, 1.5, 2, 2.5]) {
      const input = (time) => Math.min(11.3, time * speed);
      const frames = play(input, 11.3 / speed + 2, 60, kind, WHOLE);
      assert.equal(
        frames.at(-1).fades,
        0,
        `${kind}, ${speed} windows a second`,
      );
    }
  }
});

test("a normal descent is flown, a jump is a fade", () => {
  assert.equal(play(wheel(23, 0.14), 6, 60).at(-1).fades, 0);
  assert.equal(play(jump(0, 3), 3, 60).at(-1).fades, 1);
});

/** Repeatable random numbers. */
function randomFrom(seed) {
  let state = seed;
  return () => (state = (state * 16807) % 2147483647) / 2147483647;
}

/** 20 seconds without a pause, up and down at changing speeds. */
function restless(seed, end) {
  const random = randomFrom(seed);
  const way = [random() * end];
  let speed = 0;
  let until = 0;
  for (let index = 0; index < 1200; index++) {
    if (index >= until) {
      speed = random() * 8 - 4;
      until = index + 10 + random() * 80;
    }
    way.push(between(way.at(-1) + speed / 60, 0, end));
  }
  return (time) => way[Math.min(1200, Math.round(time * 60))];
}
const dragged = (speed, end) => (time) => {
  const way = (Math.min(time, 20) * speed) % (2 * end);
  return way < end ? way : 2 * end - way;
};
test("never dark for long, whatever the visitor does", () => {
  for (const [places, end] of [
    [TRIAL, 3.5],
    [WHOLE, 11.3],
  ]) {
    const inputs = [dragged(4, end), dragged(1.5, end), dragged(8, end)];
    for (let seed = 1; seed <= 30; seed++) inputs.push(restless(seed, end));
    for (const rate of RATES) {
      for (const input of inputs) {
        const frames = play(input, 22, rate, "desktop", places);
        const dark = longest(frames, rate, (opacity) => opacity === 0);
        const half = longest(frames, rate, (opacity) => opacity < 0.5);
        assert.ok(dark <= 0.25 + 1e-9, `${rate}: dark for ${dark} s`);
        assert.ok(half <= 0.4 + 1e-9, `${rate}: half dark for ${half} s`);
        const starts = frames
          .filter(({ fades }, i) => i && fades > frames[i - 1].fades)
          .map(({ time }) => time);
        const crowded = starts.some(
          (time, i) => i > 2 && time - starts[i - 3] < 1,
        );
        assert.ok(!crowded, "more than three fades in a second");
        assert.equal(frames.at(-1).opacity, 1);
        assert.equal(frames.at(-1).position, frames.at(-1).target);
      }
    }
  }
});

/** In the middle of a fade after a jump. */
function inAFade() {
  const journey = createJourney(TABLES);
  journey.place(scrollAt(0));
  for (let index = 0; index < 13; index++) {
    journey.step(scrollAt(3), 1 / 60);
  }
  assert.ok(journey.opacity < 1);
  return journey;
}

test("a stop in a fade leaves the picture whole, at its destination", () => {
  const journey = inAFade();
  assert.equal(journey.finishFade(scrollAt(3)), true);
  assert.equal(journey.opacity, 1);
  assert.equal(journey.position, 1);
  assert.equal(journey.finishFade(scrollAt(3)), false);
});

test("after a stop the picture fades across, and nothing flies", () => {
  const journey = createJourney(TABLES);
  journey.place(scrollAt(0));
  journey.resume(scrollAt(0));
  journey.step(scrollAt(0), 1 / 60);
  assert.equal(journey.opacity, 1);

  journey.resume(scrollAt(1.4));
  let before = journey.position;
  for (let index = 0; index < 60; index++) {
    journey.step(scrollAt(1.4), 1 / 60);
    if (journey.position !== before) assert.ok(journey.opacity < 0.1);
    before = journey.position;
  }
  assert.equal(journey.position, journey.target);
  assert.equal(journey.opacity, 1);
});

test("a new window is no step in time", () => {
  const journey = inAFade();
  const { position, opacity } = journey;
  journey.viewChanged({ kind: "low" }, scrollAt(2));
  assert.equal(journey.position, position);
  assert.equal(journey.opacity, opacity);
});

test("after turning the phone one fade follows, at the same position", () => {
  const journey = createJourney(TABLES);
  journey.viewChanged({ kind: "phone" }, scrollAt(1.4), true);
  journey.place(scrollAt(1.4));
  const { position } = journey;
  journey.viewChanged({ kind: "low" }, scrollAt(2.5));
  assert.ok(Math.abs(journey.position - position) < 1e-9);
  assert.equal(journey.opacity, 1);
  for (let index = 0; index < 60; index++) {
    journey.step(scrollAt(2.5), 1 / 60);
  }
  assert.equal(journey.fades, 1);
  assert.equal(journey.position, 1);
  assert.equal(journey.opacity, 1);
});

test("a fade can be asked for, and hides the moment in the dark", () => {
  const journey = createJourney(TABLES);
  journey.place(scrollAt(1.4));
  assert.equal(journey.unseen, false);
  journey.askForFade();
  let unseen = false;
  for (let index = 0; index < 60; index++) {
    journey.step(scrollAt(1.4), 1 / 60);
    unseen ||= journey.unseen;
  }
  assert.ok(unseen);
  assert.equal(journey.fades, 1);
  assert.equal(journey.opacity, 1);
});

test("after a stall nothing leaps", () => {
  const journey = createJourney(TABLES);
  journey.place(scrollAt(0));
  journey.step(scrollAt(1.2), 5);
  const way = createWay(TABLES.wide);
  assert.ok(way.degreesAt(journey.position) <= 110 * 0.05 + 1e-9);
});

test("asked in every frame until nobody sees it, there is one fade", () => {
  for (const rate of [15, 20, 25, 27, 60]) {
    const journey = createJourney(TABLES);
    journey.place(scrollAt(1.4));
    let changed = false;
    for (let index = 0; index < rate * 3; index++) {
      journey.step(scrollAt(1.4), 1 / rate);
      // As `changeLevel()` in `stage.js` does.
      if (changed) continue;
      if (journey.unseen) {
        journey.forgetFade();
        changed = true;
      } else {
        journey.askForFade();
      }
    }
    assert.ok(changed);
    assert.equal(journey.fades, 1, `${rate} frames a second`);
    assert.equal(journey.opacity, 1);
  }
});

test("a wish for a fade ends when the camera reaches a stop first", () => {
  const journey = inAFade();
  // The fade ends at the web place. Then the wish comes too early for a fade.
  while (journey.opacity < 1) journey.step(scrollAt(3), 1 / 60);
  journey.askForFade();
  assert.equal(journey.unseen, true);
  journey.forgetFade();
  for (let index = 0; index < 60; index++) {
    journey.step(scrollAt(3), 1 / 60);
  }
  assert.equal(journey.fades, 1);
});

test("before the 3D is shown, a resume leaves no fade behind", () => {
  const journey = createJourney(TABLES);
  journey.place(scrollAt(0));
  journey.resume(scrollAt(1.4));
  journey.place(scrollAt(1.4));
  for (let index = 0; index < 60; index++) {
    journey.step(scrollAt(1.4), 1 / 60);
    assert.equal(journey.opacity, 1);
  }
});

test("placed exactly at the scroll with its speed, the camera stays there", () => {
  const camera = { at: 30, speed: 60 };
  assert.deepEqual(follow(camera, 30, { follow: 18, limit: 60 }, 1 / 60), {
    at: 30,
    speed: 0,
  });
});

test("a scroll that stops in the dark is not passed", () => {
  // The whole visit, stopping at every moment around a fade.
  for (const rate of [20, 60]) {
    for (let stop = 0.2; stop < 1.4; stop += 1 / 60) {
      const input = (time) => Math.min(time, stop) * 8;
      const frames = play(input, stop + 2, rate, "desktop", WHOLE);
      for (const { position, target } of frames) {
        assert.ok(position <= target + 1e-9, `${rate}, ${stop}: ${position}`);
      }
    }
  }
});

/** Standing at the opening, with a way to let time pass: the lights after it. */
function standing(rate = 60) {
  const journey = createJourney(TABLES);
  journey.viewChanged({ kind: "desktop" }, scrollAt(0), true);
  journey.place(scrollAt(0));
  const pass = (windows, seconds) =>
    Array.from({ length: Math.round(seconds * rate) }, () => {
      journey.step(scrollAt(windows), 1 / rate);
      return journey.dimmed;
    });
  const land = (windows) => {
    do pass(windows, 1 / rate);
    while (Math.abs(journey.speed) > 0.5 || journey.opacity !== 1);
  };
  return { journey, pass, land };
}

for (const rate of [20, 28, 60]) {
  test(`the lights go down with movement and come back, at ${rate}`, () => {
    const { journey, pass, land } = standing(rate);
    assert.ok(pass(0, 1).every((dimmed) => dimmed === 0));
    let since = 0; // seconds since the first movement
    for (let time = 0; time < 2.5; time += 1 / rate) {
      pass(time * 0.7, 1 / rate);
      if (since || Math.abs(journey.speed) > 0.5) since += 1 / rate;
      if (since > 0.25 + 1e-6) assert.equal(journey.dimmed, 1, `${time}`);
    }
    assert.ok(since > 1);
    land(1.75);
    // Half a second at rest, then up within a second and never down again.
    assert.ok(pass(1.75, 0.4).every((dimmed) => dimmed === 1));
    const lights = pass(1.75, 1.3);
    assert.equal(lights.at(-1), 0);
    lights.forEach((dimmed, i) => {
      const before = lights[i - 1] ?? 1;
      assert.ok(dimmed <= before && before - dimmed < 1 / rate + 1e-6);
    });
  });
}

test("a fade takes the lights down, a new movement from where they are", () => {
  const { journey, pass, land } = standing();
  pass(2.5, 0.4);
  assert.equal(journey.fades, 1);
  assert.equal(journey.dimmed, 1);
  land(2.5);
  pass(2.5, 1);
  const { dimmed } = journey;
  assert.ok(dimmed > 0.3 && dimmed < 0.7);
  pass(2.2, 1 / 60);
  assert.ok(journey.dimmed > dimmed && journey.dimmed < dimmed + 0.1);
});

test("stopped in mid-flight the lights are up at once, and after resuming", () => {
  const { journey, pass } = standing();
  for (let time = 0; time < 2; time += 1 / 60) pass(time * 0.7, 1 / 60);
  assert.equal(journey.dimmed, 1);
  const { position } = journey;
  journey.lightsUp();
  assert.equal(journey.dimmed, 0);
  assert.equal(journey.position, position);
  journey.resume(scrollAt(2.2));
  assert.equal(journey.dimmed, 0);
  pass(2.2, 0.3);
  assert.equal(journey.dimmed, 1);
});

/**
 * Changes between dim and bright: each swing of the light by 40% of full light
 * or more is one. Returns the most in any second.
 */
function mostChanges(frames) {
  const changes = [];
  let [low, high] = [1, 1];
  let way = 0; // the last change: 1 brighter, -1 darker
  for (const { time, light } of frames) {
    low = Math.min(low, light);
    high = Math.max(high, light);
    const now = light - low >= 0.4 ? 1 : high - light >= 0.4 ? -1 : 0;
    if (!now) continue;
    low = high = light;
    if (now !== way) changes.push(time);
    way = now;
  }
  return Math.max(
    ...changes.map(
      (from) =>
        changes.filter((time) => time >= from && time < from + 1).length,
    ),
  );
}

test("quick presses on the stop control: three changes a second at most", () => {
  const rate = 60;
  // The stop control as `pause()`, `resume()` and `lightUp()` in `stage.js`.
  for (let every = 6; every <= 60; every += 3) {
    for (const first of [30, 41, 60, 75]) {
      const journey = createJourney(TABLES);
      journey.viewChanged({ kind: "desktop" }, scrollAt(0, WHOLE), true);
      journey.place(scrollAt(0, WHOLE));
      let paused = false;
      let presses = 0;
      let litAt = -Infinity;
      let waits = false;
      const frames = [];
      for (let index = 1; index < first + every * 10 + rate * 2; index++) {
        const time = index / rate;
        const scroll = scrollAt(time * 0.7, WHOLE);
        if (index === first + presses * every && presses < 10) {
          presses++;
          paused = !paused;
          if (paused) {
            journey.finishFade(scroll);
            waits = journey.dimmed > 0;
          } else {
            waits = false;
            journey.resume(scroll);
          }
        }
        if (!paused) journey.step(scroll, 1 / rate);
        if (waits && time - litAt >= LIGHTS_GAP / 1000) {
          waits = false;
          litAt = time;
          journey.lightsUp();
        }
        const { dimmed } = journey;
        const held = 9 * dimmed * dimmed * (3 - 2 * dimmed);
        frames.push({ time, light: 1 / (1 + held) });
      }
      const most = mostChanges(frames);
      assert.ok(most <= 3, `every ${every} frames from ${first}: ${most}`);
    }
  }
});

test("the lights are in the shader: three.js still has the line for them", () => {
  // `stage.js` replaces that line. If it did not find it, nothing would tell.
  const shader = ShaderChunk.tonemapping_pars_fragment;
  assert.match(shader, /float held = toneMappingExposure - 1\.;/);
  assert.doesNotMatch(
    shader,
    /CustomToneMapping\( vec3 color \) \{ return color/,
  );
});
