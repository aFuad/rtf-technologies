/**
 * The 3D, a script of its own. It sets `window.RTFScene`; `app/view.js` is the
 * only caller.
 *
 * The scene may change `style.opacity` of the canvas for its own fades. The
 * page fades the element around it, and never touches the canvas.
 *
 * **When the view changes.** `getView()` may change at any time, also without a
 * `resize` event: the status line changes `top` by itself. Whenever it has
 * changed, `view.js` calls `viewChanged()` on the running scene; `getView()` and
 * `getScroll()` are already new then. The scene fits the canvas and draws the
 * current moment once in the new view, before `viewChanged()` returns, also
 * while it is paused. It has no `resize` listener of its own.
 *
 * - The canvas gets a new size only if its own size or pixel ratio has changed.
 * - This drawing is no step in time: position, traffic and a running fade stay
 *   where they are, and the speed watch does not count it. The fade after
 *   turning the phone follows in the next frames.
 *
 * @typedef {object} RunningScene
 * @property {() => void} pause
 * @property {() => void} resume
 * @property {() => void} viewChanged
 * @property {() => void} dispose
 * @property {Inspect} inspect for tests and the status line only
 *
 * @typedef {object} Inspect
 * @property {(moment: Moment) => { calls: number, triangles: number }} draw one
 *   frame, without touching the running visit
 * @property {(milliseconds: number) => void} frame one step with this frame
 *   time, also for the speed watch
 * @property {() => State} state
 *
 * @typedef {object} Moment
 * @property {number} position
 * @property {number} [time] of the traffic, in seconds; 0 when missing
 * @property {"high" | "medium" | "low"} [level] the one in use when missing
 * @property {"path" | "above"} [camera] "above": without perspective, the middle
 *   of the plan in the middle of the canvas, whose shorter side shows 110 units
 * @property {number} [enlarge] draws so many times as fine, for the flicker test
 *
 * @typedef {object} State
 * @property {number} position of the camera
 * @property {number} target where the scroll wants it
 * @property {number} speed degrees of movement a second
 * @property {number} veil 0 clear to 1 dark: a running fade
 * @property {number} time of the traffic, in seconds
 * @property {string} level
 * @property {{ now: number, average: number, lowestFlight: number, flights: number }} frames
 *   frames a second since the last change of level; 0 if nothing was counted
 *
 * @typedef {object} SceneOptions
 * @property {"high" | "medium" | "low"} level
 * @property {boolean} force with ?view=3d: no speed watch
 * @property {() => { progress: number, windows: number }} getScroll
 * @property {() => import("../stops.js").View} getView always the current
 *   view, see above
 * @property {() => void} onReady the 3D may fade in
 * @property {(position: number) => void} onCamera only when it has changed
 * @property {(level: string) => void} onLevel at the start and after a change
 * @property {(reason: "no-webgl" | "context-lost" | "too-slow") => void} onStill
 */
import { createJourney } from "./journey.js";
import { createStage } from "./stage.js";

window.RTFScene = {
  /**
   * @param {HTMLCanvasElement} canvas
   * @param {SceneOptions} options
   * @returns {RunningScene}
   */
  start(canvas, options) {
    // The build puts the tables in here (tools/pace.mjs).
    const journey = createJourney(PACE_TABLES);
    return createStage(canvas, options, journey);
  },
};
