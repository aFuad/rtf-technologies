/**
 * A hard push of the wheel or the touchpad ends at the next text, so that it can
 * be read. Only a new push, or one that goes on, leads further.
 *
 * The page moves itself here: once a browser has begun to scroll, nothing can
 * hold back the rest of the push. A flick of the finger stays the browser's, but
 * gets the texts as places to end at (`base.css`). Keys and the scrollbar are
 * left alone.
 */
import { arrivalAt } from "../stops.js";

/** Longest step of the page after a stall, in seconds, like the camera's. */
const FRAME_MAX = 0.05;

/** All in milliseconds. After a longer silence, a turn of the wheel is new. */
const SILENCE = 160;
/** Turns that are remembered: enough for `JUDGED` on any device. */
const MOST_TURNS = 100;
/** Pixels. No turn of a wheel is so small. */
const TINY = 4;
/** A touchpad that rolls out may be late by so much on a busy computer. */
const LATE = 500;
/** Time over which speed is measured. */
const RECENT = 120;
/** In `RECENT`, in pixels: from here on even an even push is a hard one. */
const HARD = 240;
/** So long a hard push is held at least. */
const HARD_HOLD = 800;
/** A wheel that rolls out stands still so soon after its last quick turn. */
const LAST_TURNS = 1500;
/** The pace is measured over so much time, */
const PACE_TIME = 300;
/** and a hand is told by its share after so long: what rolls out has slowed. */
const KEPT = 700;
const SAME = 0.95;
/** Turns below so many pixels, in whole numbers, stay the same for so long. */
const SMALL = 8;
const PLATEAU = 1200;
/** An even push is judged by so much time, and at least so many turns. */
const JUDGED = 300;
const JUDGED_TURNS = 6;
/** Share by which an even push may still slow down in half of that. */
const EVEN = 0.92;
/** Turns so many times larger than the smallest since the stop: a new push. */
const PUSHED_AGAIN = 1.6;
/** And larger by so many pixels. */
const LEAST = 6;
/** The page follows the wheel in about this time. */
const FOLLOW = 55;
/** A flick rolls out about as far as it would go in so many seconds. */
const FLICK = 0.5;
/** A finger that rested so long before it lifts has not flicked. */
const RESTED = 80;
/** Without a scroll for so long, a flick has ended. */
const FLICK_ENDS = 150;
/**
 * Windows a second, at most. The camera keeps up with that. Faster, it falls
 * behind, and the city goes dark between two texts (`journey.js`, `VEIL`).
 */
export const FASTEST = 2.25;
/** Pixels of a line, for browsers that count in lines. */
const LINE = 40;

/**
 * Where a reader should be able to rest, in windows from the top: every section,
 * and the end of one that is higher than the window.
 * @param {(import("../stops.js").Place)[]} sections
 * @param {number} last where the page ends
 */
export function restsOf(sections, last) {
  const rests = sections.flatMap((section) => {
    const { top, height, inFlight } = section;
    const begins = arrivalAt(section);
    return !inFlight && height > 1.02 ? [begins, top + height - 1] : [begins];
  });
  return rests.map((rest) => Math.min(last, Math.max(0, rest)));
}

const middle = (values) => values.toSorted((a, b) => a - b)[values.length >> 1];

/** The last turns that fill so much time, not counting the longest gap. */
function lastTurns(turns, length) {
  let time = 0;
  let longest = 0;
  for (let count = 1; count <= turns.length; count++) {
    const { gap } = turns.at(-count);
    time += gap;
    longest = Math.max(longest, gap);
    if (time - longest >= length && count >= JUDGED_TURNS) {
      return turns.slice(-count);
    }
  }
  return undefined;
}

/**
 * Whether a hand keeps the wheel going: size and pace of the turns stay the
 * same. What only rolls out becomes smaller or slower. Medians, because a busy
 * computer passes single turns on late.
 * @param {{ size: number, gap: number }[]} turns the newest at the end
 */
function isEven(turns) {
  const judged = lastTurns(turns, JUDGED);
  if (!judged) return false;
  const count = judged.length;
  const half = count >> 1;
  const [older, newer] = [judged.slice(0, half), judged.slice(-half)];
  const of = (part, name) => middle(part.map((turn) => turn[name]));
  return (
    of(newer, "size") >= of(older, "size") * EVEN &&
    of(newer, "gap") * EVEN <= of(older, "gap")
  );
}

/**
 * Pixels a millisecond over the last turns, without the longest gap.
 * @param {{ size: number, gap: number }[]} turns
 */
function paceOf(turns) {
  const longest = Math.max(...turns.map(({ gap }) => gap));
  let time = 0;
  let way = 0;
  let left = false;
  for (const { size, gap } of turns) {
    if (!left && gap === longest) {
      left = true;
      continue;
    }
    time += gap;
    way += size;
  }
  return way / time;
}

/**
 * Tells what a hand does from what only rolls out.
 */
export function createPush() {
  let turns = []; // { time, size, gap } of this push, the last ones
  let lastTime = -Infinity;
  let lastSize = 0;
  let lastQuick = -Infinity; // the last turn without a silence before it
  let gaps = []; // the last ones before each turn, the newest at the end
  let way = 0;
  let paces = []; // { time, pace } of this push, not older than needed
  let held; // { since, smallest, larger, hard } at a text

  function isNew(time, size, direction, gap) {
    if (direction !== way) return true;
    if (gap <= SILENCE) return false;
    // Ever smaller, or hardly anything: nobody pushes.
    if (gap <= LATE && (size < lastSize || size < TINY)) return false;
    // Turns that a stall has passed on as one: no faster than before it.
    const before = paces.at(-1)?.pace;
    if (gap <= LATE && size > lastSize * 1.5 && size / gap < before * 1.2) {
      return false;
    }
    // A wheel that rolls out turns ever more slowly, but never suddenly, and
    // soon stands still. A hand pauses, or keeps its slow pace for longer.
    const all = [...gaps, gap];
    const grow =
      gap > gaps[0] * 1.15 &&
      all.every((each, i) => i === 0 || each > all[i - 1] * 0.95);
    const rollsOut =
      gap < gaps.at(-1) * 2.2 && (grow || time - lastQuick < LAST_TURNS);
    return !rollsOut;
  }

  return {
    /**
     * One turn of the wheel.
     * @param {number} delta in pixels, down is positive
     * @param {number} time in ms
     * @param {number} aim where the page is going, in pixels
     * @param {number[]} rests in pixels
     * @returns {number} where it goes now
     */
    turn(delta, time, aim, rests) {
      const direction = Math.sign(delta);
      const gap = time - lastTime;
      const fresh = isNew(time, Math.abs(delta), direction, gap);
      if (gap <= SILENCE) lastQuick = time;
      if (fresh) {
        turns = [];
        paces = [];
        held = undefined;
      }
      lastTime = time;
      lastSize = Math.abs(delta);
      gaps = [...gaps, gap].slice(-4);
      way = direction;
      const size = Math.abs(delta);
      // The first gap is the pause before the push and tells nothing.
      turns.push({ time, size, gap: turns.length ? gap : 0 });
      turns = turns.slice(-MOST_TURNS);
      const speed = turns
        .filter((turn) => time - turn.time < RECENT)
        .reduce((sum, turn) => sum + turn.size, 0);
      const even = isEven(turns);
      const latest = lastTurns(turns, PACE_TIME);
      if (latest) paces.push({ time, pace: paceOf(latest) });
      while (paces.length > 1 && time - paces[1].time >= KEPT) paces.shift();

      const leaves = held !== undefined;
      if (held) {
        // By size, not by speed: a busy computer passes turns on late or two in
        // one, which looks like a pause and a push. So one alone says nothing.
        const larger =
          size > held.smallest * PUSHED_AGAIN && size > held.smallest + LEAST;
        held.larger = larger ? held.larger + 1 : 0;
        if (!larger && size < held.smallest) {
          held.smallest = size;
          held.fell = time;
        }
        const kept =
          paces.length > 1 &&
          time - paces[0].time >= KEPT &&
          paces.at(-1).pace >= paces[0].pace * SAME;
        const shortest = held.hard ? HARD_HOLD : 0;
        const goesOn =
          kept &&
          time - held.since >= shortest &&
          (size >= SMALL || time - held.fell >= PLATEAU);
        if (held.larger < 2 && !goesOn) return aim;
        held = undefined;
      }

      // A push that begins at a text may stand up to a pixel before it.
      const near = fresh || leaves ? 1 : 0;
      const wanted = aim + delta;
      const between = rests.filter((rest) =>
        direction > 0
          ? rest > aim + near && rest <= wanted
          : rest < aim - near && rest >= wanted,
      );
      if (!between.length) return wanted;
      const hard = speed >= HARD;
      // Slowly and evenly, the reader sees each text come and go.
      if (even && !hard) return wanted;
      held = { since: time, smallest: size, larger: 0, hard, fell: time };
      return direction > 0 ? Math.min(...between) : Math.max(...between);
    },
  };
}

/**
 * How fast the finger moves the page, in pixels a second; down is positive.
 * @param {{ time: number, y: number }[]} touches the finger's last places
 */
export function flickSpeed(touches) {
  const [first, last] = [touches[0], touches.at(-1)];
  const time = last.time - first.time;
  return time > 0 ? ((first.y - last.y) / time) * 1000 : 0;
}

/**
 * Whether a flick would carry the page over a text.
 * @param {number} from pixels from the top
 * @param {number} speed from `flickSpeed()`
 * @param {number[]} rests in pixels
 */
export function passesText(from, speed, rests) {
  const to = from + speed * FLICK;
  return rests.some((rest) =>
    speed > 0 ? rest > from + 1 && rest < to : rest < from - 1 && rest > to,
  );
}

/**
 * Stopped by the reader, or without 3D for good (`view.js`): no camera has to
 * keep up, and the page scrolls as any other.
 */
const isPlain = () => document.documentElement.hasAttribute("data-reason");

/** @param {() => number[]} getRests in pixels */
function startFlicks(getRests) {
  const root = document.documentElement;
  let touches = [];
  let ending;
  let resting;
  const end = () => root.removeAttribute("data-flick");
  const endSoon = () => {
    clearTimeout(resting);
    clearTimeout(ending);
    ending = setTimeout(end, FLICK_ENDS);
  };

  addEventListener(
    "touchstart",
    () => {
      clearTimeout(ending);
      clearTimeout(resting);
      ending = undefined;
      touches = [];
      end();
    },
    { passive: true },
  );
  addEventListener(
    "touchmove",
    (event) => {
      // Two fingers enlarge the page, and an enlarged page is moved about.
      const free =
        !isPlain() &&
        event.touches.length === 1 &&
        !(visualViewport?.scale > 1);
      const time = event.timeStamp;
      touches = touches.filter((touch) => time - touch.time < RECENT);
      touches.push({ time, y: event.touches[0].clientY });
      root.toggleAttribute(
        "data-flick",
        free && passesText(scrollY, flickSpeed(touches), getRests()),
      );
      // A finger that rests sends nothing. Once it lifts, it would be too late:
      // the browser has decided by then where the page goes.
      clearTimeout(resting);
      resting = setTimeout(end, RESTED);
    },
    { passive: true },
  );
  for (const name of ["touchend", "touchcancel"]) {
    addEventListener(name, endSoon, { passive: true });
  }
  addEventListener(
    "scroll",
    () => {
      if (ending && root.hasAttribute("data-flick")) endSoon();
    },
    { passive: true },
  );
}

/**
 * @param {() => { sections: import("../stops.js").Place[], height: number }} getPlaces
 *   the sections as measured, in windows of this height
 */
export function startTextStops(getPlaces) {
  const lastPlace = () => document.documentElement.scrollHeight - innerHeight;
  const getRests = () => {
    const { sections, height } = getPlaces();
    return restsOf(sections, lastPlace() / height).map((r) => r * height);
  };
  startFlicks(getRests);

  const push = createPush();
  let aim;
  let at; // where the page was put last, in fractions of a pixel
  let before;

  function step(now) {
    // Something else has moved the page: a key, a link, the scrollbar.
    if (aim === undefined || Math.abs(scrollY - at) > 2) {
      aim = undefined;
      return;
    }
    const time = Math.min(FRAME_MAX * 1000, Math.max(0, now - before));
    before = now;
    const way = (aim - at) * (1 - Math.exp(-time / FOLLOW));
    const most = (FASTEST * getPlaces().height * time) / 1000;
    at += Math.min(most, Math.max(-most, way));
    if (Math.abs(aim - at) < 0.5) at = aim;
    scrollTo({ top: at, behavior: "instant" });
    if (at === aim) aim = undefined;
    else requestAnimationFrame(step);
  }

  addEventListener(
    "wheel",
    (event) => {
      const { deltaX, deltaY, deltaMode } = event;
      // Zoom, and sideways.
      if (event.defaultPrevented || event.ctrlKey || event.shiftKey) return;
      // The browser's own shortcuts.
      if (event.altKey || event.metaKey || isPlain()) return;
      // Zoomed in with two fingers, the wheel moves the enlarged part.
      if (visualViewport?.scale > 1) return;
      if (!event.cancelable || Math.abs(deltaX) >= Math.abs(deltaY)) return;
      event.preventDefault();

      const last = lastPlace();
      const unit = deltaMode === 1 ? LINE : deltaMode === 2 ? innerHeight : 1;
      const moving = aim !== undefined && Math.abs(scrollY - at) <= 2;
      if (!moving) at = scrollY;
      const wanted = push.turn(
        deltaY * unit,
        event.timeStamp,
        // Turned back, it goes back from here and not from where it was going.
        moving && (aim - at) * deltaY > 0 ? aim : at,
        getRests(),
      );
      aim = Math.min(last, Math.max(0, wanted));
      if (moving) return;
      if (aim === at) {
        aim = undefined;
        return;
      }
      before = performance.now();
      requestAnimationFrame(step);
    },
    { passive: false },
  );
}
