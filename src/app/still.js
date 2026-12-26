/**
 * The still pictures behind the page: which one is due, which file it is, and
 * how it is loaded and shown. `tools/still.mjs` takes the pictures from the 3D
 * with the same cameras, so a picture lies exactly where the 3D stands.
 */
import { cameraAt, CAMERA_SET_NAMES, framedAs, placeAt } from "../stops.js";

/** Names of the stops in the files, in the order of the positions. */
export const STOP_NAMES = ["opening", "web", "ai", "design", "it", "contact"];

/**
 * The three shapes of picture (`architecture.md`, "Still pictures"), in pixels.
 * `frame` is the part of the height that the window shows at least; the rest is
 * what a phone's sliding address bar uncovers.
 */
export const SHAPES = {
  wide: { width: 2430, height: 1080, frame: 900 },
  tall: { width: 1200, height: 1800, frame: 1500 },
  // `lens`: so many times as wide as the desktop camera's
  square: { width: 2000, height: 1520, frame: 1520, lens: 2.382 },
};

/** Two changes are at least so far apart, also with reduced motion, in ms. */
const PICTURE_GAP = 400;
/** A first picture that is there so soon needs no fade. */
const NO_FADE = 100;
/** A picture is loaded this much before its section, in windows. */
const NEAR = 0.9;

/** @typedef {import("../stops.js").CameraSet} CameraSet */

/**
 * @param {CameraSet} set
 * @returns {keyof typeof SHAPES}
 */
export const shapeOf = (set) =>
  framedAs(set) ? "square" : set.startsWith("tall") ? "tall" : "wide";

/** A camera as it is written in the table, without a wider lens. */
const plainCamera = (position, set) =>
  cameraAt(position, { width: 1e6, height: 1, cameraSet: set });

/**
 * The camera set whose picture serves this stop in this window. Several share
 * one when only their place differs: the services by shape alone, the others
 * when camera and vertical shift are the same.
 * @param {number} position a whole number
 * @param {CameraSet} set
 * @returns {CameraSet}
 */
export function pictureSet(position, set) {
  const shape = shapeOf(set);
  const sisters = CAMERA_SET_NAMES.filter((name) => shapeOf(name) === shape);
  if (position >= 1 && position <= 4) return sisters[0];
  const look = (name) => {
    const { at, fov, shift } = plainCamera(position, name);
    return [...at, fov, shift[1]].join();
  };
  return sisters.find((name) => look(name) === look(set));
}

/**
 * @param {number} position
 * @param {CameraSet} set the window's cameras
 */
export function pictureFile(position, set) {
  return `${STOP_NAMES[position]}-${pictureSet(position, set)}.avif`;
}

/** Every picture there is: `{ position, set, shape, file }`. */
export function allPictures() {
  return STOP_NAMES.flatMap((name, position) =>
    CAMERA_SET_NAMES.filter((set) => pictureSet(position, set) === set).map(
      (set) => ({
        position,
        set,
        shape: shapeOf(set),
        file: pictureFile(position, set),
      }),
    ),
  );
}

/**
 * Where a picture has to lie, for `opening.css`.
 * @param {number} position
 * @param {CameraSet} set
 * @returns {Record<string, number>} custom properties
 */
export function picturePlace(position, set) {
  const shape = SHAPES[shapeOf(set)];
  const [shiftX, shiftY] = plainCamera(position, set).shift;
  // The shift of the cameras that took the picture. It stays in the picture.
  const [takenX, takenY] = plainCamera(
    position,
    pictureSet(position, set),
  ).shift;
  return {
    "--shift-x": shiftX,
    "--shift-y": shiftY,
    "--taken-x": takenX,
    "--taken-y": takenY,
    "--picture-height": shape.height / shape.frame,
    "--covers": shape.width / shape.frame,
    ...(shape.lens && { "--lens": shape.lens, "--framed-as": framedAs(set) }),
  };
}

/**
 * A section and the stop whose picture belongs to it. `picture`: it asks for
 * another stop's picture than the place on the way would give.
 * @typedef {import("../stops.js").Place & { stop: number, picture?: number }} Section
 */

/**
 * Which stop's picture stands behind the page without 3D.
 *
 * @param {object} page
 * @param {boolean} page.long the long page, with flights
 * @param {number} page.progress
 * @param {number} page.scrolled in small window heights
 * @param {Section[]} page.sections all sections, in order
 * @returns {number} the position whose picture is shown
 */
export function pictureAt({ long, progress, scrolled, sections }) {
  // Half-way through a flight, unless something in it has its own picture.
  if (long) {
    const { picture } = sections[placeAt(scrolled, sections)];
    return picture ?? Math.round(progress);
  }
  // Without flights, when the next section's upper edge passes the middle of
  // the window. Under a long Founder notice even the first begins below it.
  const next = sections.findIndex(({ top }) => top > scrolled + 0.5);
  const index = Math.max(0, (next === -1 ? sections.length : next) - 1);
  return sections[index].picture ?? sections[index].stop;
}

/**
 * The stops whose pictures belong to sections that are near, so that they are
 * loaded.
 * @param {number} scrolled in small window heights
 * @param {Section[]} sections
 */
export function picturesNear(scrolled, sections) {
  const near = sections.filter(
    ({ top, height }) =>
      top < scrolled + 1 + NEAR && top + height > scrolled - NEAR,
  );
  return [...new Set(near.map(({ stop, picture }) => picture ?? stop))];
}

/**
 * Loads and changes the pictures in `.picture`. `data-stop` there is the stop
 * that is shown; at 0 the mark's outline lies under the picture. Each picture
 * has `data-state`: "shown", "under" the one shown, "leaving" to plain ground,
 * or none.
 *
 * A picture replaces the old one only when it has arrived. If it cannot be
 * loaded, plain ground takes its place, at the opening the outline.
 *
 * @param {HTMLElement} picture
 * @param {() => void} onChange another stop is shown, or its picture is there
 */
export function createStills(picture, onChange) {
  /** @type {{ file?: string, image?: HTMLImageElement, state?: "loading" | "ready" | "failed" }[]} */
  const stills = STOP_NAMES.map(() => ({}));
  let set;
  let due;
  let shown;
  let near = [];
  let use = "hidden";
  let allowed = false; // the page is painted, so pictures may load
  let fresh = true; // no picture was there yet
  let changedAt = -Infinity;
  let timer;

  const isReady = (position) => stills[position]?.state === "ready";
  const isSettled = (position) =>
    isReady(position) || stills[position]?.state === "failed";

  function place(position) {
    const { image } = stills[position];
    if (!image) return;
    image.dataset.shape = shapeOf(set);
    const entries = Object.entries(picturePlace(position, set));
    for (const [name, value] of entries) image.style.setProperty(name, value);
  }

  function load(position) {
    const still = stills[position];
    if (!allowed || still.state) return;
    const start = performance.now();
    const image = new Image();
    Object.assign(still, { image, state: "loading" });
    image.alt = "";
    image.className = "still";
    place(position);
    image.src = `assets/still/${still.file}`;
    picture.append(image);
    const end = (state) => {
      // The window may have other cameras by now.
      if (stills[position] !== still) return;
      still.state = state;
      if (state === "failed") {
        image.remove();
        still.image = undefined;
      }
      if (position !== due) return;
      change(fresh && performance.now() - start < NO_FADE);
      near.forEach(load);
    };
    image.decode().then(
      () => end("ready"),
      () => end("failed"),
    );
  }

  /** @param {"in" | "change" | "none"} fade */
  function draw(fade) {
    picture.dataset.stop = shown;
    const target = isReady(shown) ? stills[shown].image : undefined;
    if (target?.dataset.state === "shown") return;
    if (target) fresh = false;
    picture.dataset.fade = fade;
    for (const { image } of stills) {
      if (!image) continue;
      const wasShown = image.dataset.state === "shown";
      if (image === target) image.dataset.state = "shown";
      else if (wasShown) image.dataset.state = target ? "under" : "leaving";
      else delete image.dataset.state;
    }
  }

  /** Shows what is due, if it is there and the last change is long enough ago. */
  function change(atOnce = false) {
    clearTimeout(timer);
    if (due === undefined) return;
    if (use !== "hidden") load(due);
    if (use !== "seen" || shown === undefined) {
      shown = due;
      draw("none");
    } else {
      const moves = shown !== due;
      if (moves && !isSettled(due)) return;
      const wait = moves ? changedAt + PICTURE_GAP - performance.now() : 0;
      if (wait > 0) {
        timer = setTimeout(change, wait);
        return;
      }
      const fade = moves && isReady(shown) ? "change" : "in";
      if (moves) changedAt = performance.now();
      shown = due;
      draw(atOnce ? "none" : fade);
    }
    onChange();
  }

  return {
    /** The stop shown now, with or without a picture. */
    get shown() {
      return shown;
    },
    /** Whether the due stop's picture stands there. */
    get ready() {
      return shown === due && isReady(due);
    },
    /** The page has been painted: pictures may load from now on. */
    allow() {
      allowed = true;
      change();
    },
    /** @param {CameraSet} next the window's cameras */
    setCameras(next) {
      if (next === set) return;
      set = next;
      stills.forEach((still, position) => {
        const file = pictureFile(position, set);
        if (file !== still.file) {
          still.image?.remove();
          stills[position] = { file };
        }
        place(position);
      });
      change();
    },
    /**
     * @param {number} position the stop whose picture is due
     * @param {"hidden" | "covered" | "seen"} how "hidden": the 3D runs, so none
     *   is loaded; "covered": a frozen 3D lies over it until it is there
     * @param {number[]} others to load after it
     */
    show(position, how, others) {
      near = how === "hidden" ? [] : others;
      if (position !== due || how !== use) {
        due = position;
        use = how;
        change();
      }
      if (isSettled(due)) near.forEach(load);
    },
  };
}
