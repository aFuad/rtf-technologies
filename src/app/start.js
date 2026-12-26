/**
 * Runs in `<head>` before the first paint and fixes everything that would
 * otherwise move under the reader: review note, window kind, page length, and
 * whether motion stays stopped.
 */
import {
  isChecked,
  opensStill,
  rememberStill,
  withoutStill,
} from "./language.js";
import { isOwnComputer } from "./notice.js";
import { markWindowKind } from "./window-size.js";

const SOFTWARE = /swiftshader|llvmpipe|microsoft basic render/i;

/** Why the 3D cannot be tried at all, or undefined. */
function whyNot3d(forced) {
  if (!forced && matchMedia("(prefers-reduced-motion: reduce)").matches) {
    return "reduced-motion";
  }
  const gl = document.createElement("canvas").getContext("webgl2");
  if (!gl) return "no-webgl";
  const info = gl.getExtension("WEBGL_debug_renderer_info");
  const renderer = String(
    gl.getParameter(info ? info.UNMASKED_RENDERER_WEBGL : gl.RENDERER),
  );
  // Browsers allow only a few contexts at a time.
  gl.getExtension("WEBGL_lose_context")?.loseContext();
  return !forced && SOFTWARE.test(renderer) ? "software" : undefined;
}

const root = document.documentElement;
const forced =
  isOwnComputer(location) &&
  new URLSearchParams(location.search).get("view") === "3d";
const reason = whyNot3d(forced);

// Before the window kind: the note changes the cameras.
if (isChecked(window.RTF_SETTINGS, root.lang)) {
  root.removeAttribute("data-note");
}
markWindowKind();

const still = opensStill({
  type: performance.getEntriesByType("navigation")[0]?.type,
  search: location.search,
  state: history.state,
});
const address = withoutStill(location.href);
if (address !== location.href || history.state?.still) {
  rememberStill(still, address);
}

root.dataset.view = "still";
if (reason) {
  root.dataset.reason = reason;
} else {
  root.dataset.length = "long";
  if (still) root.dataset.reason = "stopped";
}
