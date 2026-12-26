/**
 * Whether a click follows the link in this tab. With one of these keys the
 * browser opens the link elsewhere.
 * @param {Pick<MouseEvent, "ctrlKey" | "metaKey" | "shiftKey" | "altKey">} click
 */
export function staysHere({ ctrlKey, metaKey, shiftKey, altKey }) {
  return !(ctrlKey || metaKey || shiftKey || altKey);
}

/**
 * Links to a section jump at once, which the browser does by itself. Here the
 * focus follows to the section's title, so that a screen reader reads it.
 */
export function startJumps() {
  const focusTitle = () => {
    if (location.hash.length < 2) return;
    document
      .getElementById(location.hash.slice(1))
      ?.querySelector("[data-title]")
      ?.focus({ preventScroll: true });
  };

  document.addEventListener("click", (event) => {
    if (event.defaultPrevented || !staysHere(event)) return;
    if (!(event.target instanceof Element)) return;
    if (event.target.closest('a[href^="#"]')) {
      // After the browser has followed the link.
      setTimeout(focusTitle);
    }
  });
  // An address with a section. The browser goes there itself while it loads,
  // and would take an earlier focus away again.
  addEventListener("load", () => {
    if (document.activeElement === document.body) focusTitle();
  });
}
