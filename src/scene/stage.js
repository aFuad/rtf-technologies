/**
 * Renderer, camera and frame loop. It puts the pieces together: the journey
 * says where the camera is, the city how it looks there, the speed watch which
 * quality the device can bear.
 */
import {
  ACESFilmicToneMapping,
  OrthographicCamera,
  PerspectiveCamera,
  WebGLRenderer,
} from "three";
import { cameraAt } from "../stops.js";
import { createCity, soft } from "./city/city.js";
import { FRAME_MAX } from "./journey.js";
import { createSpeedWatch, levelBelow, LEVELS } from "./quality.js";

const EXPOSURE = 1.12;
/** Ready after this many quick frames in a row, or after so long, in ms. */
const QUICK_FRAMES = 3;
const QUICK = 50;
const LONGEST_TRY = 1000;
/**
 * The positions where something new comes into view. Each is drawn once unseen,
 * so that nothing reaches the graphics chip for the first time during a flight.
 */
const FIRST_SEEN = [1, 2, 3, 3.5];
/** Seconds: traffic stands while the canvas fades in, then gets going. */
const FADE_IN = 0.4;
const TRAFFIC_WAKES = 1.2;
/** So long, in ms, a change of level waits for a moment when nobody sees it. */
const LONGEST_WAIT = 2000;
/** From straight above: units of the plan along the canvas's shorter side. */
const ABOVE_SPAN = 110;

function createRenderer(canvas) {
  const renderer = new WebGLRenderer({
    canvas,
    antialias: true,
    powerPreference: "high-performance",
  });
  renderer.toneMapping = ACESFilmicToneMapping;
  renderer.toneMappingExposure = EXPOSURE;
  return renderer;
}

/** The browser refuses a 3D context: nothing to draw with. */
function createNothing(level) {
  const nothing = () => {};
  return {
    pause: nothing,
    resume: nothing,
    viewChanged: nothing,
    dispose: nothing,
    inspect: {
      draw: nothing,
      frame: nothing,
      state: () => ({
        position: 0,
        target: 0,
        speed: 0,
        veil: 0,
        time: 0,
        level,
        frames: createSpeedWatch(level).numbers,
      }),
    },
  };
}

/**
 * @param {HTMLCanvasElement} canvas
 * @param {import("./index.js").SceneOptions} options
 * @param {ReturnType<typeof import("./journey.js").createJourney>} journey
 * @returns {import("./index.js").RunningScene}
 */
export function createStage(canvas, options, journey) {
  const { force, getScroll, getView, onReady, onCamera, onLevel, onStill } =
    options;
  let { level } = options;
  let renderer;
  try {
    renderer = createRenderer(canvas);
  } catch {
    onStill("no-webgl");
    return createNothing(level);
  }

  const city = createCity();
  const watch = createSpeedWatch(level);
  const eye = new PerspectiveCamera();
  const above = new OrthographicCamera();
  above.position.set(50, 300, -50);
  above.up.set(0, 0, -1);
  above.lookAt(50, 0, -50);

  let request = 0;
  let last; // time of the last frame; undefined after any break
  let paused = false;
  let prepared = false; // shaders are ready
  const firsts = [...FIRST_SEEN]; // still to be drawn unseen
  let ready = false; // onReady() was called
  let over = false;
  let tried = 0;
  let quick = 0;
  let time = 0; // of the traffic, in seconds
  let awake = 0; // seconds since the traffic began to move
  let changedAt; // time of the last viewChanged() that a frame's time may contain
  let lower = false; // the level must go down
  let waited = 0;
  let shownPosition;
  let shownOpacity = 1;

  // ---- drawing

  let size = { width: 0, height: 0 };
  let buffer = "";

  function measure() {
    size = { width: canvas.clientWidth, height: canvas.clientHeight };
  }

  /** @param {number} enlarge for the flicker test: exactly so many times as fine */
  function fitBuffer(ratio, enlarge) {
    const width = Math.floor(size.width * ratio) * enlarge;
    const height = Math.floor(size.height * ratio) * enlarge;
    // A new size empties the canvas and costs time, also if it is the same.
    if (buffer === `${width}x${height}`) return;
    buffer = `${width}x${height}`;
    renderer.setDrawingBufferSize(width, height, 1);
  }

  /** The city fills the small window below `top`; the canvas shows more. */
  function aimEye({ at, look, fov, shift }, view) {
    const { width, height } = size;
    const cityHeight = view.height - view.top;
    eye.fov = fov;
    eye.aspect = width / cityHeight;
    // Nothing is ever closer; from high up this keeps thin layers apart.
    eye.near = Math.min(20, Math.max(0.3, at[2] * 0.1));
    eye.far = 6000;
    eye.position.set(at[0], at[2], -at[1]);
    eye.lookAt(look[0], look[2], -look[1]);
    eye.setViewOffset(
      width,
      cityHeight,
      shift[0] * width,
      shift[1] * cityHeight - view.top,
      width,
      height,
    );
  }

  function aimAbove() {
    const unit = ABOVE_SPAN / Math.min(size.width, size.height) / 2;
    above.left = -size.width * unit;
    above.right = size.width * unit;
    above.top = size.height * unit;
    above.bottom = -size.height * unit;
    above.far = 600;
    above.updateProjectionMatrix();
  }

  function draw(moment) {
    const quality = LEVELS[moment.level];
    const view = getView();
    const pose = cameraAt(moment.position, view);
    fitBuffer(
      Math.min(devicePixelRatio, quality.pixelRatio),
      moment.enlarge ?? 1,
    );
    if (moment.camera === "above") aimAbove();
    else aimEye(pose, view);
    city.update({
      position: moment.position,
      eyeHeight: pose.at[2],
      time: moment.time,
      quality,
      everything: moment.everything,
    });
    renderer.render(city.scene, moment.camera === "above" ? above : eye);
  }

  function drawNow() {
    const { position } = journey;
    draw({ position, time, level });
    if (position !== shownPosition) {
      shownPosition = position;
      onCamera(position);
    }
    if (journey.opacity !== shownOpacity) {
      shownOpacity = journey.opacity;
      canvas.style.opacity = shownOpacity === 1 ? "" : String(shownOpacity);
    }
  }

  // ---- time

  /** Frames drawn unseen, until they are quick or a second has passed. */
  function prepare(ms) {
    if (firsts.length) {
      draw({ position: firsts.shift(), time, level, everything: true });
      return;
    }
    journey.place(getScroll());
    drawNow();
    tried += ms;
    quick = ms > 0 && ms < QUICK ? quick + 1 : 0;
    if (quick < QUICK_FRAMES && tried < LONGEST_TRY) return;
    ready = true;
    awake = -FADE_IN;
    onReady();
  }

  /** Lowers the level when nobody sees it. */
  function changeLevel(ms) {
    waited += ms;
    if (!journey.unseen) {
      if (waited >= LONGEST_WAIT) journey.askForFade();
      return;
    }
    journey.forgetFade();
    lower = false;
    level = levelBelow(level);
    watch.levelChanged(level);
    onLevel(level);
  }

  function advance(ms) {
    if (!ready) return prepare(ms);
    const seconds = ms / 1000;
    journey.step(getScroll(), seconds);
    const step = Math.min(seconds, FRAME_MAX);
    awake += step;
    time += step * soft([0, TRAFFIC_WAKES], awake);

    const verdict =
      ms > 0 &&
      changedAt === undefined &&
      watch.frame(ms, journey.position, journey.fades);
    if (verdict === "still" && !force) {
      stop();
      onStill("too-slow");
      return;
    }
    if (verdict === "lower" && !force && !lower) {
      lower = true;
      waited = 0;
    }
    if (lower) changeLevel(ms);
    drawNow();
  }

  function frame(now) {
    request = requestAnimationFrame(frame);
    const ms = last === undefined ? 0 : now - last;
    last = now;
    advance(ms);
    // A frame's time ends before the resize event of the same moment. Then the
    // work for the new size is in the time of the frame after it.
    if (now > changedAt) changedAt = undefined;
  }

  function run() {
    if (over || paused || !prepared || document.hidden) return;
    cancelAnimationFrame(request);
    last = undefined;
    request = requestAnimationFrame(frame);
  }

  /** The loop alone; the picture stays. */
  function halt() {
    cancelAnimationFrame(request);
    last = undefined;
  }

  function stop() {
    over = true;
    halt();
  }

  // ---- events

  function onVisibility() {
    if (document.hidden) halt();
    else run();
  }

  function onLost(event) {
    event.preventDefault();
    if (over) return;
    stop();
    onStill("context-lost");
  }

  /** A shader that this graphics chip refuses would leave the picture black. */
  function shadersWork() {
    const gl = renderer.getContext();
    return renderer.info.programs.every(({ program }) =>
      gl.getProgramParameter(program, gl.LINK_STATUS),
    );
  }

  async function start() {
    measure();
    journey.viewChanged(getView(), getScroll(), true);
    journey.place(getScroll());
    await city.drawPictures();
    if (over) return;
    await renderer.compileAsync(city.scene, eye);
    if (over) return;
    if (!shadersWork()) {
      stop();
      onStill("no-webgl");
      return;
    }
    prepared = true;
    run();
  }

  canvas.addEventListener("webglcontextlost", onLost);
  document.addEventListener("visibilitychange", onVisibility);
  onLevel(level);
  start().catch(() => {
    if (over) return;
    stop();
    onStill("no-webgl");
  });

  return {
    pause() {
      paused = true;
      halt();
      // Never frozen in the dark.
      if (over) return;
      const faded = journey.finishFade(getScroll());
      if (faded && prepared) drawNow();
    },
    resume() {
      if (!paused) return;
      paused = false;
      awake = 0;
      journey.resume(getScroll());
      run();
    },
    /** The rules are in `index.js`, "When the view changes". */
    viewChanged() {
      if (over) return;
      changedAt = performance.now();
      measure();
      journey.viewChanged(getView(), getScroll(), paused || !ready);
      if (prepared) drawNow();
    },
    dispose() {
      stop();
      canvas.removeEventListener("webglcontextlost", onLost);
      document.removeEventListener("visibilitychange", onVisibility);
      city.dispose();
      renderer.dispose();
      // Without this the canvas keeps its memory for the rest of the visit.
      if (!renderer.getContext().isContextLost()) renderer.forceContextLoss();
    },
    inspect: {
      draw({ position, time: at = 0, level: as = level, camera, enlarge }) {
        draw({ position, time: at, level: as, camera, enlarge });
        const { calls, triangles } = renderer.info.render;
        return { calls, triangles };
      },
      frame(ms) {
        advance(ms);
        changedAt = undefined;
      },
      state: () => ({
        position: journey.position,
        target: journey.target,
        speed: journey.speed,
        veil: 1 - journey.opacity,
        time,
        level,
        frames: watch.numbers,
      }),
    },
  };
}
