/**
 * Runs in the test's browser before the page loads. It gives the test the
 * frames: when they come, how long each one takes, and what a visitor saw in
 * each. So no result depends on how fast this computer is.
 *
 * Playwright's clock (`page.clock`) moves the time. Its own frames are always
 * 16 ms long, so this replaces `requestAnimationFrame`.
 *
 * Everything is in `window.control`.
 *
 * @param {object} options
 * @param {string} [options.graphicsCard] the name the browser reports
 */
export function controlPage({ graphicsCard }) {
  const control = (window.control = {
    /** Length of a frame, in milliseconds. */
    frameTime: 1000 / 60,
    /** Lengths of single frames that come first. */
    nextFrameTimes: [],
    /** Called before every frame with the time in ms, to scroll by script. */
    beforeFrame: undefined,
    /** One entry for each frame since the 3D was started, see `look()`. */
    seen: [],
    /** Pictures that the scene has drawn. */
    pictures: 0,
    /** The last picture's work: draw calls, and copies of one shape in all. */
    work: { calls: 0, copies: 0 },
    /**
     * Off, the graphics chip gets no work, and thousands of frames take no
     * time. On only in tests that look at the picture.
     */
    drawing: false,
    layoutShift: 0,
    /** The window has a new size, and the page learns it in the next frame. */
    resized: false,
    hide(hidden) {
      isHidden = hidden;
      document.dispatchEvent(new Event("visibilitychange"));
    },
  });

  // ---- frames

  let isHidden = false;
  let callbacks = new Map();
  let running = new Map(); // the callbacks of the present frame
  let lastId = 0;
  let planned = false;

  function planFrame() {
    if (planned) return;
    planned = true;
    setTimeout(runFrame, control.nextFrameTimes.shift() ?? control.frameTime);
  }

  /**
   * The order is a browser's: first the time is taken, then come the resize
   * events, then the callbacks. None in a hidden tab.
   *
   * One difference: a browser runs waiting promises after each callback, here
   * they run after the whole frame. Nothing on the page depends on it.
   */
  function runFrame() {
    planned = false;
    if (isHidden) return;
    const now = performance.now();
    control.beforeFrame?.(now);
    if (control.resized) {
      control.resized = false;
      window.dispatchEvent(new CustomEvent("resize"));
    }
    running = callbacks;
    callbacks = new Map();
    // One that an earlier one cancels is left out, because it is gone by then.
    for (const callback of running.values()) callback(now);
    look(now);
    if (callbacks.size) planFrame();
  }

  window.requestAnimationFrame = (callback) => {
    callbacks.set(++lastId, callback);
    planFrame();
    return lastId;
  };
  window.cancelAnimationFrame = (id) => {
    callbacks.delete(id);
    running.delete(id);
  };

  // The browser's own event waits for the next frame of the test.
  window.addEventListener("resize", (event) => {
    if (event instanceof CustomEvent) return;
    event.stopImmediatePropagation();
    control.resized = true;
    planFrame();
  });

  // Playwright keeps every tab visible.
  Object.defineProperty(Document.prototype, "hidden", {
    get: () => isHidden,
  });
  Object.defineProperty(Document.prototype, "visibilityState", {
    get: () => (isHidden ? "hidden" : "visible"),
  });
  document.addEventListener("visibilitychange", () => {
    if (!isHidden && callbacks.size) planFrame();
  });

  function look(now) {
    const scene = window.sceneAccess?.scene;
    if (!scene) return;
    const { position, target, level } = scene.inspect.state();
    const { opacity } = document.querySelector("canvas").style;
    control.seen.push({
      now,
      shown: document.documentElement.dataset.view === "3d",
      position,
      target,
      level,
      /** 1 clear, 0 dark. */
      light: opacity === "" ? 1 : Number(opacity),
    });
  }

  new PerformanceObserver((list) => {
    for (const { value } of list.getEntries()) control.layoutShift += value;
  }).observe({ type: "layout-shift", buffered: true });

  // ---- graphics

  const gl = WebGL2RenderingContext.prototype;
  const { clear, getParameter } = gl;
  // The scene empties the canvas once for each picture.
  gl.clear = function (...options) {
    control.pictures++;
    control.work = { calls: 0, copies: 0 };
    return clear.apply(this, options);
  };
  const UNMASKED_RENDERER = 0x9246;
  gl.getParameter = function (name) {
    return graphicsCard && name === UNMASKED_RENDERER
      ? graphicsCard
      : getParameter.call(this, name);
  };
  for (const name of [
    "drawArrays",
    "drawElements",
    "drawArraysInstanced",
    "drawElementsInstanced",
  ]) {
    const draw = gl[name];
    gl[name] = function (...options) {
      control.work.calls++;
      if (name.endsWith("Instanced")) control.work.copies += options.at(-1);
      if (control.drawing) draw.apply(this, options);
    };
  }
}
