/**
 * The one definition of the window kinds (`ux-spec.md`, section 3).
 *
 * @typedef {"desktop" | "low" | "phone" | "short" | "very-low"} WindowKind
 *
 * @param {number} width width of the browser window
 * @param {number} height the small window height (`100svh`)
 * @returns {{ kind: WindowKind, nearlySquare: boolean }}
 */
export function windowKind(width, height) {
  if (width >= 600 && height < 500) {
    return { kind: "low", nearlySquare: width < 1.5 * height };
  }
  if (width < 700 || width < height) {
    const kind = height < 320 ? "very-low" : height < 600 ? "short" : "phone";
    return { kind, nearlySquare: false };
  }
  return { kind: "desktop", nearlySquare: width < 1.5 * height };
}

/**
 * Kinds with the phone layout and the tall cameras.
 * @param {WindowKind} kind
 */
export function isTall(kind) {
  return kind !== "desktop" && kind !== "low";
}
