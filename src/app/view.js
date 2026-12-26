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
import { isOwnComputer } from "./notice.js";
import { pictureAt } from "./still.js";
import { visibleSoFar, visibleTimeout } from "./visible-time.js";
import { markWindowKind, smallWindowHeight } from "./window-size.js";

/** A scene that is ready later than this, in visible time, is dropped. */
const LOAD_LIMIT = 10_000;
/** So long a key press meant for the stop control does not start the action. */
const KEY_GUARD = 500;
/** From here on nothing on the page follows the camera any more. */
const LAST_FOLLOWED_POSITION = 0.15;

export function startView() {
  const root = document.documentElement;
  const picture = document.querySelector(".picture");
  const scene = document.querySelector(".scene");
  const header = document.querySelector(".header");
  const stop = document.querySelector(".stop");
  const openingText = document.querySelector("#opening .text");
  const openingAction = document.querySelector("#opening .action");
  const headerAction = document.querySelector(".header .action");
  const sections = [...document.querySelectorAll("[data-section]")];
  const stops = sections.filter((section) => section.dataset.position);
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

  // ---- places, measured on loading and resizing, never while scrolling

  function measure() {
    const height = smallWindowHeight();
    const placeOf = (section) => {
      const box = section.getBoundingClientRect();
      return { top: (box.top + scrollY) / height, height: box.height / height };
    };
    const lengthOf = (name) =>
      parseFloat(getComputedStyle(root).getPropertyValue(name)) || 0;
    const top = lengthOf("--page-top");
    const label = document.createRange();
    label.selectNodeContents(openingAction);
    measured = {
      innerWidth,
      width: scene.clientWidth,
      height,
      top,
      sections: sections.map(placeOf),
      stops: stops.map(placeOf),
      // Scrolled so far, the header's fade reaches the label of the opening's
      // own action.
      actionCovered:
        label.getBoundingClientRect().top +
        scrollY -
        header.firstElementChild.getBoundingClientRect().height -
        lengthOf("--header-fade") -
        top,
    };
  }

  function getScroll() {
    const windows = scrollY / measured.height;
    return { progress: progressAt(windows, measured.stops), windows };
  }

  function followCamera(position) {
    const value = String(Math.min(position, LAST_FOLLOWED_POSITION));
    if (openingText.style.getPropertyValue("--camera-position") !== value) {
      openingText.style.setProperty("--camera-position", value);
    }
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
    const shown = pictureAt({
      long,
      progress,
      scrolled,
      places: measured.stops,
    });
    if (picture.dataset.stop !== String(shown)) picture.dataset.stop = shown;
    // With the 3D, also a frozen one, onCamera has the last word.
    if (!scene.hasAttribute("data-shown")) followCamera(shown);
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
    measure();
    const place = keepPlace(
      scrolled,
      before.sections,
      measured.sections,
      wasTall !== isTall(windowState.kind),
    );
    scrollTo({ top: place * measured.height, behavior: "instant" });
    lastScroll = scrollY;
    update();
    running?.viewChanged();
  }

  // ---- the 3D

  function getView() {
    const { width, height, top } = measured;
    return { width, height, top, ...windowState };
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
    try {
      await loadCode();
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
    scene.toggleAttribute("data-shown", true);
    followCamera(cameraPosition);
    root.dataset.view = "3d";
    delete root.dataset.reason;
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
    const hadFocus = document.activeElement === stop;
    scene.removeAttribute("data-shown");
    root.dataset.view = "still";
    root.dataset.reason = reason;
    if (hadFocus) focusAction();
    update();
    dropScene();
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

  function toggleMotion() {
    stopped = !stopped;
    stop.querySelector(".stop-label").textContent = stopped
      ? stop.dataset.resume
      : stop.dataset.stop;
    stop.toggleAttribute("data-stopped", stopped);
    if (stopped) {
      cancelLimit();
      running?.pause();
      root.dataset.view = "still";
      root.dataset.reason = "stopped";
      return;
    }
    delete root.dataset.reason;
    running?.resume();
    if (ready) {
      show3d();
    } else {
      limitLoading(LOAD_LIMIT);
      if (!running) begin();
    }
  }

  // ---- start

  measure();
  update();
  let lastScroll = scrollY;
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
  const measureAgain = () => {
    const { width, height, top } = measured;
    measure();
    update();
    if (
      measured.width !== width ||
      measured.height !== height ||
      measured.top !== top
    ) {
      running?.viewChanged();
    }
  };
  document.fonts.ready.then(measureAgain);
  new MutationObserver(measureAgain).observe(root, {
    attributes: true,
    attributeFilter: ["style"],
  });

  if (!long) return;
  stop.addEventListener("click", toggleMotion);
  reducedMotion.addEventListener("change", ({ matches }) => {
    if (matches && !forced) giveUp("reduced-motion");
  });
  const visible = visibleSoFar(
    performance.now(),
    document.hidden,
    performance.getEntriesByType("visibility-state"),
  );
  limitLoading(LOAD_LIMIT - visible);
  // After the page has loaded and been painted, so that the text never waits.
  const beginSoon = () => requestAnimationFrame(() => setTimeout(begin));
  if (document.readyState === "complete") beginSoon();
  else addEventListener("load", beginSoon, { once: true });
}
