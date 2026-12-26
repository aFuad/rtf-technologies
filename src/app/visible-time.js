/**
 * Time limits that count only while the page is visible. In a hidden tab the
 * browser holds back the frames that the 3D needs to load, so that time must
 * not count against it.
 */

/**
 * How long the page has been visible since it was opened.
 * @param {number} now milliseconds since the opening
 * @param {boolean} hidden whether it is hidden now
 * @param {{ name: string, startTime: number }[]} changes the browser's
 *   "visibility-state" entries, in order; empty where it keeps none
 */
export function visibleSoFar(now, hidden, changes) {
  if (!changes.length) return hidden ? 0 : now;
  return changes.reduce((sum, { name, startTime }, index) => {
    const end = changes[index + 1]?.startTime ?? now;
    return name === "visible" ? sum + end - startTime : sum;
  }, 0);
}

/**
 * Calls `onEnd` once after `length` milliseconds of visible time.
 * @param {number} length
 * @param {() => void} onEnd
 * @param {Document} [page]
 * @returns {() => void} cancels it
 */
export function visibleTimeout(length, onEnd, page = document) {
  let left = length;
  let since;
  let timer;
  const hold = () => {
    if (timer === undefined) return;
    clearTimeout(timer);
    timer = undefined;
    left -= performance.now() - since;
  };
  const cancel = () => {
    hold();
    page.removeEventListener("visibilitychange", follow);
  };
  const follow = () => {
    hold();
    if (page.hidden) return;
    since = performance.now();
    timer = setTimeout(
      () => {
        cancel();
        onEnd();
      },
      Math.max(0, left),
    );
  };
  page.addEventListener("visibilitychange", follow);
  follow();
  return cancel;
}
