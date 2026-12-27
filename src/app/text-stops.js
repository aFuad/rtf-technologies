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
/** Pixels. No turn of a wheel is so small. */
const TINY = 4;
/** A touchpad that rolls out may be late by so much on a busy computer. */
const LATE = 500;
/** Time over which speed is measured. */
const RECENT = 120;
/** Held for so long, a push that has not slowed down is meant. */
const LONGEST_HOLD = 800;
/** Share of the highest speed that a push without a hand soon falls below. */
const STILL_PUSHED = 0.9;
/** Turns so many times larger than the smallest since the stop: a new push. */
const PUSHED_AGAIN = 1.6;
/** And larger by so many pixels. */
const LEAST = 6;
/** The page follows the wheel in about this time. */
const FOLLOW = 55;
/** A flick rolls out about as far as it would go in so many seconds. */
const FLICK = 0.5;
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

/**
 * Tells what a hand does from what only rolls out.
 */
export function createPush() {
  let turns = []; // { time, size }, not older than `RECENT`
  let lastTime = -Infinity;
  let lastSize = 0;
  let gaps = []; // the last ones before each turn, the newest at the end
  let way = 0;
  let highest = 0;
  let held; // { since, smallest, larger } at a text

  function isNew(size, direction, gap) {
    if (direction !== way) return true;
    if (gap <= SILENCE) return false;
    // Ever smaller, or hardly anything: nobody pushes.
    if (gap <= LATE && (size < lastSize || size < TINY)) return false;
    // A wheel that rolls out turns ever more slowly: the gaps grow, but never
    // suddenly. A hand keeps its pace, or pauses.
    const all = [...gaps, gap];
    const grow = all.every((g, i) => i === 0 || g > all[i - 1] * 0.95);
    const rollsOut = grow && gap < gaps.at(-1) * 2.2 && gap > gaps[0] * 1.15;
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
      if (isNew(Math.abs(delta), direction, gap)) {
        turns = [];
        highest = 0;
        held = undefined;
      }
      lastTime = time;
      lastSize = Math.abs(delta);
      gaps = [...gaps, gap].slice(-4);
      way = direction;
      turns.push({ time, size: Math.abs(delta) });
      turns = turns.filter((turn) => time - turn.time < RECENT);
      const speed = turns.reduce((sum, { size }) => sum + size, 0);
      highest = Math.max(highest, speed);

      if (held) {
        // By size, not by speed: a busy computer passes turns on late or two in
        // one, which looks like a pause and a push. So one alone says nothing.
        const size = Math.abs(delta);
        const larger =
          size > held.smallest * PUSHED_AGAIN && size > held.smallest + LEAST;
        held.larger = larger ? held.larger + 1 : 0;
        if (!larger) held.smallest = Math.min(held.smallest, size);
        const goesOn =
          time - held.since > LONGEST_HOLD && speed >= highest * STILL_PUSHED;
        if (held.larger < 2 && !goesOn) return aim;
        held = undefined;
        highest = speed;
      }

      const wanted = aim + delta;
      const between = rests.filter((rest) =>
        direction > 0
          ? rest > aim + 1 && rest <= wanted
          : rest < aim - 1 && rest >= wanted,
      );
      if (!between.length) return wanted;
      held = { since: time, smallest: Math.abs(delta), larger: 0 };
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

/** @param {() => number[]} getRests in pixels */
function startFlicks(getRests) {
  const root = document.documentElement;
  let touches = [];
  let ending;
  const end = () => root.removeAttribute("data-flick");
  const endSoon = () => {
    clearTimeout(ending);
    ending = setTimeout(end, FLICK_ENDS);
  };

  addEventListener(
    "touchstart",
    () => {
      clearTimeout(ending);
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
      const free = event.touches.length === 1 && !(visualViewport?.scale > 1);
      const time = event.timeStamp;
      touches = touches.filter((touch) => time - touch.time < RECENT);
      touches.push({ time, y: event.touches[0].clientY });
      root.toggleAttribute(
        "data-flick",
        free && passesText(scrollY, flickSpeed(touches), getRests()),
      );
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
