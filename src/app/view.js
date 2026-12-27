/**
 * Decides what stands behind the page: still picture or 3D. Nothing here ever
 * changes the page's length or the reader's place.
 *
 * On `<html>`: `data-view` ("still" | "3d"), `data-reason` (why it is still:
 * "stopped" or a reason code; missing while the 3D loads or runs) and
 * `data-level`.
 */
import { keepPlace, progressAt } from "../stops.js";
import { isTall } from "../window-kind.js";
import { createNotice, isOwnComputer } from "./notice.js";
import { createStills, pictureAt, picturesNear } from "./still.js";
import { visibleSoFar, visibleTimeout } from "./visible-time.js";
import { markWindowKind, smallWindowHeight } from "./window-size.js";

/** A scene that is ready later than this, in visible time, is dropped. */
const LOAD_LIMIT = 10_000;
/** The 3D waits so long for the rest of the page, in ms, and no longer. */
const BEGIN_AFTER = 3000;
/** So long a key press meant for the stop control does not start the action. */
const KEY_GUARD = 500;
/**
 * So long after resuming the picture stays, in ms. If the page was scrolled
 * meanwhile, the scene first fades out where it was stopped (`journey.js`), and
 * that nobody should see.
 */
const RESUME_AFTER = 200;
/**
 * So long, in ms, a stop lasts at least. Each stop ends a running fade at once,
 * so quick presses would make the whole picture flash (TS-30). Never shorten it
 * without a new flash test.
 */
export const SHORTEST_STOP = 500;
/** From here on the opening's text follows the camera no more. */
const LAST_FOLLOWED_POSITION = 0.15;
/** Up to here the contact's text does not follow it yet. */
const FIRST_FOLLOWED_POSITION = 4.8;
/** Between these the logo row on phones is away (`base.css`, `ux-spec.md`). */
const LOGO_LEAVES = 0.6;
const LOGO_RETURNS = 4.3;

/**
 * Where the sections stand, measured from the window's upper edge, in window
 * heights. One without a position of its own belongs to the stop before it,
 * unless it scrolls by inside a flight.
 * @param {boolean} long the long page, with flights
 * @param {number} height of the window
 * @returns {(import("./still.js").Section & { id: string, isStop: boolean })[]}
 */
export function measureSections(long, height) {
  let stop = 0;
  return [...document.querySelectorAll("[data-section]")].map((section) => {
    const { position, picture } = section.dataset;
    const box = section.getBoundingClientRect();
    if (position) stop = Number(position);
    return {
      id: section.id,
      top: box.top / height,
      height: box.height / height,
      inFlight: long && section.closest(".flight") !== null,
      isStop: Boolean(position),
      stop,
      ...(picture && { picture: Number(picture) }),
    };
  });
}

/**
 * The camera's stops: each lasts until the end of the sections that belong to
 * it.
 * @param {ReturnType<typeof measureSections>} sections
 * @returns {import("../stops.js").Place[]}
 */
export function stopsOf(sections) {
  const stops = [];
  for (const { top, height, inFlight, isStop } of sections) {
    if (isStop) stops.push({ top, height });
    else if (!inFlight) stops.at(-1).height = top + height - stops.at(-1).top;
  }
  return stops;
}

/**
 * The stop control's presses. A stop works at once. A resume too soon after it
 * waits, with nothing changed on the page; another press takes it back. So the
 * last press counts, and the control always says what the picture does.
 * @param {(stopped: boolean) => void} turn
 * @param {() => void} pressAgain presses the control when the wait is over
 * @returns {() => void} for each press
 */
export function createPresses(turn, pressAgain) {
  let stopped = false;
  let fresh = false; // stopped a moment ago
  let resumeWanted = false;
  return () => {
    if (fresh) {
      resumeWanted = !resumeWanted;
      return;
    }
    stopped = !stopped;
    turn(stopped);
    if (!stopped) return;
    fresh = true;
    resumeWanted = false;
    setTimeout(() => {
      fresh = false;
      if (resumeWanted) pressAgain();
    }, SHORTEST_STOP);
  };
}

/** A held Enter key clicks again and again; only its first click counts. */
export function ignoreHeldEnter(event) {
  if (event.repeat && event.key === "Enter") event.preventDefault();
}

/** @returns {() => { sections: ReturnType<typeof measureSections>, height: number }} */
export function startView() {
  const root = document.documentElement;
  const picture = document.querySelector(".picture");
  const scene = document.querySelector(".scene");
  const header = document.querySelector(".header");
  const stop = document.querySelector(".stop");
  const openingText = document.querySelector("#opening .text");
  const contactText = document.querySelector("#contact .text");
  const openingAction = document.querySelector("#opening .action");
  const headerAction = document.querySelector(".header .action");
  const reducedMotion = matchMedia("(prefers-reduced-motion: reduce)");
  const long = root.dataset.length === "long";
  const forced =
    isOwnComputer(location) &&
    new URLSearchParams(location.search).get("view") === "3d";

  let windowState = markWindowKind();
  let measured;
  let running; // what RTFScene.start returned
  let code; // the promise of scene.js
  let ready = false;
  let cameraPosition = 0; // the last one from the scene
  let stopped = false;
  let over = !long;
  let cancelLimit = () => {};
  let showing; // the timer that shows the 3D after resuming
  const notice = createNotice(measureAgain);
  const stills = createStills(picture, onPicture);

  // ---- places, measured on loading and resizing, never while scrolling

  function measure() {
    notice.fit(isTall(windowState.kind));
    const height = smallWindowHeight();
    const sections = measureSections(long, height).map((section) => ({
      ...section,
      top: section.top + scrollY / height,
    }));
    const lengthOf = (name) =>
      parseFloat(getComputedStyle(root).getPropertyValue(name)) || 0;
    const pageTop = lengthOf("--page-top");
    const label = document.createRange();
    label.selectNodeContents(openingAction);
    measured = {
      innerWidth,
      width: scene.clientWidth,
      height,
      pageTop,
      noticeHeight: notice.height,
      sections,
      stops: stopsOf(sections),
      // Scrolled so far, the header's fade reaches the label of the opening's
      // own action.
      actionCovered:
        label.getBoundingClientRect().top +
        scrollY -
        header.firstElementChild.getBoundingClientRect().height -
        lengthOf("--header-fade") -
        pageTop,
    };
  }

  function getScroll() {
    const windows = scrollY / measured.height;
    return { progress: progressAt(windows, measured.stops), windows };
  }

  /** Visible height of what stands above the page. */
  function topNow() {
    const { pageTop, noticeHeight } = measured;
    return Math.max(pageTop, noticeHeight - Math.max(0, scrollY));
  }

  let lastTop;
  /** The city's space begins under the Founder notice while that is in view. */
  function followTop() {
    const top = topNow();
    if (top === lastTop) return;
    lastTop = top;
    if (top === measured.pageTop) picture.style.removeProperty("--city-top");
    else picture.style.setProperty("--city-top", `${top}px`);
    running?.viewChanged();
  }

  function setPosition(element, value) {
    if (element.style.getPropertyValue("--camera-position") !== String(value)) {
      element.style.setProperty("--camera-position", value);
    }
  }

  function followCamera(position) {
    setPosition(openingText, Math.min(position, LAST_FOLLOWED_POSITION));
    // Only the three states that make a difference there.
    const logo = position <= LOGO_LEAVES ? 0 : position < LOGO_RETURNS ? 1 : 5;
    setPosition(header, logo);
    // 4 also while the opening's picture stands behind the idea in words: the
    // contact's text may come up over the bright R and needs its ground.
    setPosition(contactText, position < FIRST_FOLLOWED_POSITION ? 4 : position);
  }

  function update() {
    // One action at a time, and always one (US-01/AC-5). The header's stays
    // while it has the focus.
    const inHeader =
      scrollY >= measured.actionCovered ||
      document.activeElement === headerAction;
    header.toggleAttribute("data-action", inHeader);
    openingAction.toggleAttribute("data-covered", inHeader);

    const { progress, windows: scrolled } = getScroll();
    const { sections } = measured;
    const covered = scene.hasAttribute("data-shown");
    stills.show(
      pictureAt({ long, progress, scrolled, sections }),
      !covered ? "seen" : stopped ? "covered" : "hidden",
      picturesNear(scrolled, sections),
    );
    // With the 3D, also a frozen one, onCamera has the last word.
    if (!covered) followCamera(stills.shown);
    followTop();
  }

  /** Another still picture stands behind the page, or has arrived. */
  function onPicture() {
    if (stopped && stills.ready && scene.hasAttribute("data-shown")) {
      // It takes over from the frozen 3D.
      scene.removeAttribute("data-shown");
      scene.toggleAttribute("data-leaving", true);
      update();
    }
    if (!scene.hasAttribute("data-shown")) followCamera(stills.shown);
  }

  let waiting = false;
  function updateSoon() {
    if (waiting) return;
    waiting = true;
    requestAnimationFrame(() => {
      waiting = false;
      update();
    });
  }

  function onResize() {
    const before = measured;
    const widthChanged = innerWidth !== before.innerWidth;
    const height = smallWindowHeight();
    // A phone's address bar slides away: nothing has changed.
    if (!widthChanged && height === before.height) return;

    // Read before the layout changes, because the browser may move the page.
    const scrolled = lastScroll / before.height;
    const wasTall = isTall(windowState.kind);
    if (widthChanged || navigator.maxTouchPoints === 0) {
      windowState = markWindowKind();
    }
    stills.setCameras(windowState.cameraSet);
    measure();
    const place = keepPlace(
      scrolled,
      before.sections,
      measured.sections,
      wasTall !== isTall(windowState.kind),
    );
    scrollTo({ top: place * measured.height, behavior: "instant" });
    lastScroll = scrollY;
    lastTop = undefined; // the scene has to hear of the new size in any case
    update();
  }

  // ---- the 3D

  function getView() {
    const { width, height } = measured;
    return { width, height, top: topNow(), ...windowState };
  }

  function whichLevel() {
    return matchMedia("(pointer: coarse)").matches ? "medium" : "high";
  }

  function loadCode() {
    code ??= new Promise((resolve, reject) => {
      const script = document.createElement("script");
      script.src = "assets/scene.js";
      script.onload = resolve;
      script.onerror = reject;
      document.head.append(script);
    });
    return code;
  }

  function limitLoading(limit) {
    cancelLimit();
    cancelLimit = visibleTimeout(limit, () => giveUp("timeout"));
  }

  async function begin() {
    if (over || stopped || running) return;
    try {
      await loadCode();
      // Things may have changed meanwhile.
      if (over || stopped || running) return;
      running = window.RTFScene.start(scene.querySelector("canvas"), {
        level: whichLevel(),
        force: forced,
        getScroll,
        getView,
        onReady() {
          if (over || ready) return;
          ready = true;
          cancelLimit();
          if (!stopped) show3d();
        },
        onCamera(position) {
          cameraPosition = position;
          if (scene.hasAttribute("data-shown")) followCamera(position);
        },
        onLevel(level) {
          root.dataset.level = level;
        },
        onStill: giveUp,
      });
      // The scene may have given up before it returned.
      if (over) dropScene();
    } catch {
      giveUp("load-failed");
    }
  }

  function show3d() {
    clearTimeout(showing);
    scene.removeAttribute("data-leaving");
    scene.toggleAttribute("data-shown", true);
    followCamera(cameraPosition);
    root.dataset.view = "3d";
    delete root.dataset.reason;
    update();
  }

  function dropScene() {
    const old = running;
    running = undefined;
    try {
      old?.dispose();
    } catch {
      // A lost 3D may fail while it cleans up. The still version stands already.
    }
  }

  /** The still version takes over for the rest of the visit. */
  function giveUp(reason) {
    if (over) return;
    over = true;
    cancelLimit();
    clearTimeout(showing);
    const hadFocus = document.activeElement === stop;
    scene.removeAttribute("data-shown");
    scene.removeAttribute("data-leaving");
    root.dataset.view = "still";
    root.dataset.reason = reason;
    if (hadFocus) focusAction();
    update();
    dropScene();
    notice.tell({ reason });
  }

  /** The control is gone: focus goes on beside it, without starting a call. */
  function focusAction() {
    const action = [...document.querySelectorAll(".action")].find(
      (link) =>
        link.getClientRects().length > 0 &&
        getComputedStyle(link).visibility === "visible",
    );
    if (!action) return;
    const ignoreKeys = (event) => {
      if (event.key === "Enter" || event.key === " ") event.preventDefault();
    };
    action.addEventListener("keydown", ignoreKeys);
    setTimeout(
      () => action.removeEventListener("keydown", ignoreKeys),
      KEY_GUARD,
    );
    action.focus({ preventScroll: true });
  }

  function setStopped(value) {
    stopped = value;
    stop.querySelector(".stop-label").textContent = stopped
      ? stop.dataset.resume
      : stop.dataset.stop;
    stop.toggleAttribute("data-stopped", stopped);
    if (stopped) {
      cancelLimit();
      clearTimeout(showing);
      running?.pause();
      root.dataset.view = "still";
      root.dataset.reason = "stopped";
      update();
      return;
    }
    delete root.dataset.reason;
    running?.resume();
    if (ready && scene.hasAttribute("data-shown")) {
      show3d();
    } else if (ready) {
      root.dataset.view = "3d";
      showing = setTimeout(show3d, RESUME_AFTER);
    } else {
      limitLoading(LOAD_LIMIT);
      if (!running) begin();
    }
  }

  // ---- start

  // After the first paint, so that no picture makes the text wait.
  const afterPaint = (next) => requestAnimationFrame(() => setTimeout(next));

  let lastScroll = scrollY;
  stills.setCameras(windowState.cameraSet);
  measure();
  update();
  if (!long) notice.tell({ reason: root.dataset.reason });
  afterPaint(stills.allow);
  addEventListener(
    "scroll",
    () => {
      // While a resize is being handled, the browser scrolls by itself.
      if (innerWidth === measured.innerWidth) lastScroll = scrollY;
      updateSoon();
    },
    { passive: true },
  );
  addEventListener("resize", onResize);
  headerAction.addEventListener("blur", updateSoon);
  // The font may change line breaks, and the status line sets --page-top.
  function measureAgain() {
    const { width, height } = measured;
    measure();
    if (measured.width !== width || measured.height !== height) {
      lastTop = undefined;
    }
    update();
  }
  document.fonts.ready.then(measureAgain);
  new MutationObserver(measureAgain).observe(root, {
    attributes: true,
    attributeFilter: ["style"],
  });

  const getPlaces = () => measured;
  if (!long) return getPlaces;
  // A real click, because `language.js` listens for it too.
  const pressAgain = () => {
    if (!over) stop.click();
  };
  stop.addEventListener("click", createPresses(setStopped, pressAgain));
  stop.addEventListener("keydown", ignoreHeldEnter);
  reducedMotion.addEventListener("change", ({ matches }) => {
    if (matches && !forced) giveUp("reduced-motion");
  });
  const visible = visibleSoFar(
    performance.now(),
    document.hidden,
    performance.getEntriesByType("visibility-state"),
  );
  limitLoading(LOAD_LIMIT - visible);
  // The load event also waits for the opening's picture, which may never come.
  const beginSoon = () => afterPaint(begin);
  if (document.readyState === "complete") {
    beginSoon();
  } else {
    addEventListener("load", beginSoon, { once: true });
    afterPaint(() => setTimeout(begin, BEGIN_AFTER));
  }
  return getPlaces;
}
