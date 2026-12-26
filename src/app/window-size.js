import { cameraSet } from "../stops.js";
import { windowKind } from "../window-kind.js";

/**
 * `100svh` in pixels. Unlike `innerHeight` it stays the same while a phone's
 * address bar slides away.
 */
export function smallWindowHeight() {
  const ruler = document.createElement("div");
  ruler.style.cssText = "position:absolute;visibility:hidden;height:100svh";
  document.documentElement.append(ruler);
  const { height } = ruler.getBoundingClientRect();
  ruler.remove();
  return height || innerHeight;
}

/**
 * Decides the window kind and writes it on `<html>` for the CSS: `data-kind`,
 * `data-nearly-square`, and `data-camera-set`, which the outline follows.
 */
export function markWindowKind() {
  const root = document.documentElement;
  const height = smallWindowHeight();
  const { kind, nearlySquare } = windowKind(innerWidth, height);
  // Set by the page's template, because `start.js` runs before the note exists.
  const note = root.hasAttribute("data-note");
  const camera = cameraSet({
    width: innerWidth,
    height,
    kind,
    nearlySquare,
    note,
  });
  root.dataset.kind = kind;
  root.toggleAttribute("data-nearly-square", nearlySquare);
  root.dataset.cameraSet = camera;
  return { kind, nearlySquare, note, cameraSet: camera };
}
