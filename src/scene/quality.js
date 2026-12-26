/**
 * The quality levels and the speed watch (`architecture.md`, "Quality levels").
 */

/** `pixelRatio` at most; `traffic` as a share of all trails. */
export const LEVELS = {
  high: { pixelRatio: 2, wetRoad: true, traffic: 1 },
  medium: { pixelRatio: 1.5, wetRoad: true, traffic: 1 },
  low: { pixelRatio: 1, wetRoad: false, traffic: 0.5 },
};

/** @param {string} level */
export function levelBelow(level) {
  const names = Object.keys(LEVELS);
  return names[names.indexOf(level) + 1];
}

/** Frames a second below which the level goes down one step. */
export const STEP_DOWN_BELOW = 28;
/** Frames a second at the lowest level below which the still version takes over. */
export const STILL_BELOW = 25;

/** All in milliseconds. */
const WINDOW = 3000;
const SHORTEST_FLIGHT = 1000;
const IGNORED_START = 1000;
/** A longer frame is a pause. */
const PAUSE = 100;
/** A pause that ends sooner than this after the last one is repeated. */
const REPEATED_WITHIN = 10_000;
/** One frame counts as at most this. */
const LONGEST_FRAME = 250;
/** Time over which "now" is measured. */
const NOW = 1000;

/** Frames of the last `length` milliseconds, in real time. */
function createWindow(length) {
  const frames = [];
  let sum = 0;
  return {
    add(ms) {
      frames.push(ms);
      sum += ms;
      while (sum - frames[0] >= length) sum -= frames.shift();
    },
    get rate() {
      return sum ? (frames.length * 1000) / sum : 0;
    },
  };
}

/** One frame as a verdict counts it. */
const counted = (ms) => Math.min(ms, LONGEST_FRAME);

/**
 * The newest frames for a verdict. One pause proves nothing, so the longest
 * frame is left out, unless it is a repeated pause.
 */
function createSample() {
  const frames = [];
  /** The newest frames that last so long without the one left out, or all. */
  function newest(length) {
    let sum = 0;
    let longest = 0;
    let count = 0;
    while (count < frames.length && sum - longest < length) {
      count++;
      const { ms, repeated } = frames.at(-count);
      sum += ms;
      if (!repeated) longest = Math.max(longest, ms);
    }
    return { count, time: sum - longest, leftOut: longest ? 1 : 0 };
  }
  return {
    add(ms, repeated) {
      frames.push({ ms: counted(ms), repeated });
    },
    /** Older frames are never needed again. */
    keep(length) {
      frames.splice(0, frames.length - newest(length).count);
    },
    /** Frames a second, or undefined if they are too short for a verdict. */
    rateOver(length) {
      const { count, time, leftOut } = newest(Infinity);
      return time >= length ? ((count - leftOut) * 1000) / time : undefined;
    },
  };
}

/**
 * The same for a whole flight. It may rest in the middle for hours, so only sums
 * are kept.
 */
function createFlightSample() {
  let count = 0;
  let sum = 0;
  let longest = 0;
  return {
    add(ms, repeated) {
      count++;
      sum += counted(ms);
      if (!repeated) longest = Math.max(longest, counted(ms));
    },
    /** Frames a second, or undefined if the flight was too short. */
    get rate() {
      const time = sum - longest;
      return time >= SHORTEST_FLIGHT
        ? ((count - (longest ? 1 : 0)) * 1000) / time
        : undefined;
    },
  };
}

/**
 * Counts frames and says when the 3D is too heavy. Time in a hidden tab or with
 * motion stopped never reaches it.
 *
 * A flight counts if it was flown from one stop to another without a fade and
 * took at least a second, without its longest frame.
 *
 * @param {string} level
 */
export function createSpeedWatch(level) {
  let sinceStart = 0;
  /** End of the last pause, in the time of `sinceStart`. */
  let lastPause;
  let recent;
  let now;
  let frames;
  let time;
  let flights;
  let lowestFlight;
  /** The stop where the camera was last, and the flight since then. */
  let stop;
  let flight;

  function countAgain() {
    lastPause = undefined;
    recent = createSample();
    now = createWindow(NOW);
    frames = 0;
    time = 0;
    flights = 0;
    lowestFlight = 0;
    stop = undefined;
    flight = undefined;
  }
  countAgain();

  /** Must be asked once for each frame, after its time was added. */
  function isRepeatedPause(ms) {
    if (ms <= PAUSE) return false;
    const repeated =
      lastPause !== undefined && sinceStart - lastPause < REPEATED_WITHIN;
    lastPause = sinceStart;
    return repeated;
  }

  /**
   * Returns the flight that this frame has ended, if it counts.
   * @param {(sample: { add: (ms: number, repeated: boolean) => void }) => void} judge adds the
   *   frame to what is judged
   */
  function followFlight(ms, position, fades, judge) {
    if (position % 1 !== 0 && stop !== undefined && !flight) {
      flight = { frames: 0, time: 0, fades, sample: createFlightSample() };
    }
    if (flight) {
      flight.frames++;
      flight.time += ms;
      judge(flight.sample);
      if (flight.fades !== fades) {
        flight = undefined;
        stop = undefined;
      }
    }
    if (position % 1 !== 0) return undefined;
    const ended = flight;
    const from = stop;
    flight = undefined;
    stop = position;
    if (!ended || from === position) return undefined;
    const judged = ended.sample.rate;
    return judged && { judged, rate: (ended.frames * 1000) / ended.time };
  }

  return {
    /**
     * @param {number} ms real time since the last frame
     * @param {number} position where the camera is now
     * @param {number} fades how many fades have begun so far
     * @returns {"lower" | "still" | undefined} what must happen
     */
    frame(ms, position, fades) {
      const ignored = sinceStart < IGNORED_START;
      sinceStart += ms;
      frames++;
      time += ms;
      now.add(ms);
      // Not remembered from the first second either.
      const repeated = !ignored && isRepeatedPause(ms);
      const judge = (sample) => {
        if (!ignored) sample.add(ms, repeated);
      };
      const ended = followFlight(ms, position, fades, judge);
      if (ended) {
        lowestFlight = flights
          ? Math.min(lowestFlight, ended.rate)
          : ended.rate;
        flights++;
      }
      if (ignored) return undefined;

      judge(recent);
      recent.keep(WINDOW);
      const rate = recent.rateOver(WINDOW);
      if (!levelBelow(level)) return rate < STILL_BELOW ? "still" : undefined;
      return rate < STEP_DOWN_BELOW || ended?.judged < STEP_DOWN_BELOW
        ? "lower"
        : undefined;
    },

    /** The count begins again. @param {string} next */
    levelChanged(next) {
      level = next;
      countAgain();
    },

    /**
     * Since the last change of level, in real time, not rounded. 0 stands for
     * "nothing counted yet".
     */
    get numbers() {
      return {
        now: now.rate,
        average: time ? (frames * 1000) / time : 0,
        lowestFlight,
        flights,
      };
    },
  };
}
