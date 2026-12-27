/**
 * From scrolling to the camera's position: shared-out pace, following, and the
 * fade ("veil") in place of a long flight (`motion.md`, section 3).
 *
 * Inside, the way is measured in degrees of movement and not in position, so
 * that the picture never whips past.
 */
import { isTall } from "../window-kind.js";

/**
 * `follow` per second; `limit` in degrees of movement a second. To feel. A
 * lower `follow` smooths the steps of a wheel. The limit has to let the camera
 * keep up with a brisk scroll of 2.5 windows a second: behind it, a flight ends
 * in a fade. A higher limit needs a new flash test, TS-30.
 */
const FLIGHT = {
  wide: { follow: 12, limit: 110 },
  tall: { follow: 14, limit: 110 },
};
/** Seconds, but `behind` in stops and `speed` in windows a second. */
const VEIL = {
  behind: 0.95,
  left: 0.35,
  calm: 0.12,
  speed: 0.5,
  back: 0.05,
  out: 0.18,
  in: 0.3,
  gap: 0.25,
  dark: 0.1,
  show: 0.8,
};
/**
 * The lights go down while the picture moves, or it would flash (I-91): seconds
 * down, at rest before they return, and back up. From `moves` degrees a second
 * on it moves. Never shorten these without a new flash test, TS-30.
 */
const LIGHTS = { moves: 0.5, down: 0.25, rest: 0.5, up: 1 };
/** Longest step of the camera after a stall, in seconds. */
export const FRAME_MAX = 0.05;
/** Longest step of a fade after a stall. */
const FADE_STEP_MAX = 0.25;
/** So close, in degrees, the camera has arrived. Far less than a pixel. */
const ARRIVED = 0.002;

/**
 * Speed within a flight: part of its length, share of the full pace. The
 * descent begins with the first scroll and takes 2.3 windows.
 */
const DESCENT_SPEED = [
  [0, 0],
  [0.8 / 2.3, 0.3],
  [1.15 / 2.3, 1],
  [1.8 / 2.3, 1],
  [1, 0],
];
const FLIGHT_SPEED = [
  [0, 0],
  [0.2, 1],
  [0.65, 1],
  [1, 0],
];

/** The part of the way that is done after a part of the flight's length. */
function partDone(speeds, part) {
  if (part >= 1) return 1;
  let done = 0;
  let all = 0;
  for (let index = 1; index < speeds.length; index++) {
    const [start, from] = speeds[index - 1];
    const [end, to] = speeds[index];
    const length = end - start;
    all += (length * (from + to)) / 2;
    const way = Math.min(length, Math.max(0, part - start));
    done += from * way + ((to - from) * way * way) / (2 * length);
  }
  return done / all;
}

/**
 * @param {import("../../tools/pace.mjs").PaceTable} table
 * @returns the way through the whole visit, in degrees of movement
 */
export function createWay({ totals, shares }) {
  const starts = [0];
  totals.forEach((total) => starts.push(starts.at(-1) + total));
  const last = totals.length;
  const flightOf = (position) =>
    Math.min(last - 1, Math.max(0, Math.floor(position)));

  return {
    /** Where the camera should be for `progress` from `getScroll()`. */
    goalAt(progress) {
      const flight = flightOf(progress);
      const speeds = flight === 0 ? DESCENT_SPEED : FLIGHT_SPEED;
      return (
        starts[flight] + totals[flight] * partDone(speeds, progress - flight)
      );
    },
    degreesAt(position) {
      const flight = flightOf(position);
      const steps = shares[flight].length - 1;
      const at = (position - flight) * steps;
      const step = Math.min(steps - 1, Math.floor(at));
      const from = shares[flight][step];
      const share = from + (shares[flight][step + 1] - from) * (at - step);
      return starts[flight] + totals[flight] * share;
    },
    positionAt(degrees) {
      // Stops are whole numbers exactly, also the last one.
      if (degrees >= starts[last]) return last;
      let flight = 0;
      while (flight < last - 1 && degrees >= starts[flight + 1]) flight++;
      const share = Math.min(1, (degrees - starts[flight]) / totals[flight]);
      const list = shares[flight];
      let low = 0;
      let high = list.length - 1;
      while (high - low > 1) {
        const middle = (low + high) >> 1;
        if (list[middle] <= share) low = middle;
        else high = middle;
      }
      const part = (share - list[low]) / (list[high] - list[low]);
      return flight + (low + part) / (list.length - 1);
    },
  };
}

const clamp = (value, limit) => Math.min(limit, Math.max(-limit, value));

/**
 * One frame of a well-damped spring towards `goal`: its exact solution. Added
 * up step by step it would never come to rest at 20 frames a second.
 */
export function follow({ at, speed }, goal, { follow: f, limit }, dt) {
  const d = at - goal;
  const b = speed + f * d;
  const k = Math.exp(-f * dt);
  let next = goal + (d + b * dt) * k;
  let nextSpeed = clamp((speed - b * f * dt) * k, limit);
  const most = limit * dt;
  if (Math.abs(next - at) > most) {
    const way = Math.sign(next - at);
    next = at + way * most;
    nextSpeed = way * limit;
  }
  // Never past the scroll, also when it turns back and meets the camera, or
  // stops right after a dark moment.
  if ((next - goal) * d < 0 || d === 0) return { at: goal, speed: 0 };
  if (Math.abs(next - goal) < ARRIVED && Math.abs(nextSpeed) < ARRIVED * f) {
    return { at: goal, speed: 0 };
  }
  return { at: next, speed: nextSpeed };
}

/**
 * @typedef {{ progress: number, windows: number }} Scroll from `getScroll()`
 *
 * @param {{ wide: import("../../tools/pace.mjs").PaceTable, tall: import("../../tools/pace.mjs").PaceTable }} paceTables
 */
export function createJourney(paceTables) {
  const ways = {
    wide: createWay(paceTables.wide),
    tall: createWay(paceTables.tall),
  };
  let shape = "wide";
  let camera = { at: 0, speed: 0 };
  let goal = 0;
  /** "clear", "out", "dark" or "in". */
  let veil = "clear";
  let opacity = 1;
  let clearFor = Infinity;
  let darkFor = 0;
  let calmFor = 0;
  let windows; // scrolled length in the last frame
  let fadeWanted = false;
  let fades = 0;
  let dimmed = 0; // the lights: 1 is down
  let restFor = Infinity;

  const positionAt = (degrees) => ways[shape].positionAt(degrees);

  function land() {
    camera = { at: goal, speed: 0 };
  }

  function lightsUp() {
    dimmed = 0;
    restFor = Infinity;
  }

  /** Lets the lights down or up. A fade counts as movement. */
  function dim(seconds) {
    const moves = veil !== "clear" || Math.abs(camera.speed) > LIGHTS.moves;
    restFor = moves ? 0 : restFor + seconds;
    const change =
      restFor < LIGHTS.rest ? seconds / LIGHTS.down : -seconds / LIGHTS.up;
    dimmed = Math.min(1, Math.max(0, dimmed + change));
  }

  function startFade() {
    fadeWanted = false;
    veil = "out";
    fades++;
  }

  /** Whether the way that is left is too long to be flown. */
  function tooFar() {
    const calm = calmFor >= VEIL.calm;
    if (clearFor < VEIL.gap) return false;
    const behind = Math.abs(positionAt(goal) - positionAt(camera.at));
    if (behind > VEIL.behind && (calm || clearFor >= VEIL.show)) return true;
    const left = Math.abs(goal - camera.at) / FLIGHT[shape].limit;
    return calm && left > VEIL.left;
  }

  return {
    get position() {
      return positionAt(camera.at);
    },
    get target() {
      return positionAt(goal);
    },
    /** Degrees of movement a second. */
    get speed() {
      return camera.speed;
    },
    /** Of the canvas. */
    get opacity() {
      return opacity;
    },
    /** How far the lights are down, 0 to 1. */
    get dimmed() {
      return dimmed;
    },
    /** How many fades have begun; a flight with one was not flown. */
    get fades() {
      return fades;
    },
    /** Nobody sees a change of quality: standing at a stop, or dark. */
    get unseen() {
      return (
        opacity === 0 ||
        (camera.speed === 0 && camera.at === goal && this.position % 1 === 0)
      );
    },

    /**
     * To where the scroll is, without a flight or fade: before the 3D is shown.
     * @param {Scroll} scroll
     */
    place(scroll) {
      windows = scroll.windows;
      goal = ways[shape].goalAt(scroll.progress);
      land();
      veil = "clear";
      opacity = 1;
      lightsUp();
    },

    /**
     * One frame.
     * @param {Scroll} scroll
     * @param {number} seconds real time since the last frame
     */
    step(scroll, seconds) {
      if (seconds <= 0) return;
      const dt = Math.min(seconds, FRAME_MAX);
      const fade = Math.min(seconds, FADE_STEP_MAX);
      const moved = Math.abs(scroll.windows - (windows ?? scroll.windows));
      windows = scroll.windows;
      // One long frame is a stall of the computer and not a rest of the reader.
      calmFor = moved < VEIL.speed * seconds ? calmFor + dt : 0;
      const goalBefore = goal;
      goal = ways[shape].goalAt(scroll.progress);

      if (veil === "clear") {
        clearFor += seconds;
        if (tooFar() || (fadeWanted && clearFor >= VEIL.gap)) startFade();
      }
      if (veil === "clear" || veil === "in") {
        camera = follow(camera, goal, FLIGHT[shape], dt);
      }
      if (veil === "out") {
        camera.speed = 0;
        opacity = Math.max(0, opacity - fade / VEIL.out);
        if (opacity === 0) {
          veil = "dark";
          darkFor = 0;
        }
      } else if (veil === "dark") {
        darkFor += seconds;
        if (calmFor >= VEIL.back || darkFor >= VEIL.dark) {
          // On from here at the pace of the scroll.
          const pace = (goal - goalBefore) / seconds;
          camera = { at: goal, speed: clamp(pace, FLIGHT[shape].limit) };
          veil = "in";
        }
      }
      if (veil === "in") {
        opacity = Math.min(1, opacity + fade / VEIL.in);
        if (opacity === 1) {
          veil = "clear";
          clearFor = 0;
        }
      }
      dim(fade);
    },

    /** At once, for a stop in mid-flight: the frozen picture is never dim. */
    lightsUp,

    /**
     * A fade that hides a change, as soon as the rules on darkness allow. May be
     * asked for in every frame: a running fade already does it.
     */
    askForFade() {
      if (veil === "clear") fadeWanted = true;
    },
    /** The change has happened. */
    forgetFade() {
      fadeWanted = false;
    },

    /**
     * The window has changed. No step in time: the camera keeps its position.
     * After a change between wide and tall one fade follows.
     * @param {import("../stops.js").View} view
     * @param {Scroll} scroll
     * @param {boolean} [quietly] without a fade
     */
    viewChanged(view, scroll, quietly = false) {
      // The page has moved, not the visitor.
      windows = scroll.windows;
      const now = isTall(view.kind) ? "tall" : "wide";
      if (now === shape) return;
      const { position } = this;
      const target = this.target;
      shape = now;
      camera = { at: ways[shape].degreesAt(position), speed: 0 };
      goal = ways[shape].degreesAt(target);
      if (!quietly && veil === "clear") startFade();
    },

    /**
     * Ends a running fade at once, for a stop in the middle of it.
     * @param {Scroll} scroll
     * @returns {boolean} whether there was one
     */
    finishFade(scroll) {
      if (veil === "clear") return false;
      goal = ways[shape].goalAt(scroll.progress);
      land();
      veil = "clear";
      opacity = 1;
      clearFor = 0;
      return true;
    },

    /**
     * After a stop. If the page was scrolled meanwhile, the picture fades
     * across: the camera never flies while nobody scrolls.
     * @param {Scroll} scroll
     */
    resume(scroll) {
      windows = scroll.windows;
      goal = ways[shape].goalAt(scroll.progress);
      if (veil === "clear" && Math.abs(goal - camera.at) > ARRIVED) startFade();
      camera.speed = 0;
    },
  };
}
