/**
 * The three languages: which one still carries the review note, and links that
 * open the same section and keep motion stopped (`architecture.md`, section 2).
 */
import { staysHere } from "./jumps.js";

/** The Founder's mark for each language that a fluent reader has to check. */
const CHECKED_MARKS = { en: "ingilis_yoxlanilib", ru: "rus_yoxlanilib" };

/**
 * Whether the Founder has marked a language as checked. Only `true` counts, so
 * that a slip in the file never hides the note.
 * @param {any} settings `window.RTF_SETTINGS`, possibly missing or damaged
 * @param {string} lang
 */
export function isChecked(settings, lang) {
  return settings?.[CHECKED_MARKS[lang]] === true;
}

/**
 * Whether the page opens with motion stopped: asked for by a language link, or
 * left so before going Back or Forward. Reloading always starts afresh.
 * @param {object} visit
 * @param {string} [visit.type] of the browser's navigation entry
 * @param {string} visit.search
 * @param {any} visit.state `history.state`
 */
export function opensStill({ type, search, state }) {
  if (type === "reload") return false;
  return new URLSearchParams(search).has("still") || state?.still === true;
}

/** The address without the mark for stopped motion. */
export function withoutStill(address) {
  const url = new URL(address);
  if (url.searchParams.has("still")) url.searchParams.delete("still");
  return url.href;
}

/**
 * The section in the middle of the window. A flight belongs to the section it
 * leads to, as in `keepPlace` (`stops.js`).
 * @param {{ id: string, bottom: number }[]} sections in order
 * @param {number} middle measured like `bottom`
 */
export function sectionAt(sections, middle) {
  return (sections.find(({ bottom }) => middle < bottom) ?? sections.at(-1)).id;
}

/** The opening needs no name: it is where a page begins. */
export function languageAddress(file, section, still) {
  const hash = section === "opening" ? "" : `#${section}`;
  return `${file}${still ? "?still" : ""}${hash}`;
}

/** Keeps the choice in this page's entry in the tab's history, nowhere else. */
export function rememberStill(still, address = location.href) {
  history.replaceState(still ? { still: true } : null, "", address);
}

export function startLanguages() {
  const stop = document.querySelector(".stop");
  // The visitor's choice. `data-reason` would not do: if the 3D is lost while it
  // is stopped, it names the loss instead.
  const isStopped = () => stop.hasAttribute("data-stopped");

  // `start.js` has found that motion is to stay stopped. `view.js` learns it
  // the way a visitor would say it, before it loads anything.
  if (document.documentElement.dataset.reason === "stopped" && !isStopped()) {
    stop.click();
  }

  const remember = () => {
    if (isStopped() !== (history.state?.still === true)) {
      rememberStill(isStopped());
    }
  };
  // After `view.js`, which was there first.
  stop.addEventListener("click", remember);
  // A jump to a section makes a new entry in the history.
  addEventListener("popstate", remember);
  addEventListener("hashchange", remember);

  for (const link of document.querySelectorAll(".language")) {
    const address = link.getAttribute("href");
    const prepare = (event) => {
      if (link.hasAttribute("aria-current") && staysHere(event)) {
        event.preventDefault();
        return;
      }
      const sections = [...document.querySelectorAll("[data-section]")].map(
        (section) => ({
          id: section.id,
          bottom: section.getBoundingClientRect().bottom,
        }),
      );
      const here = sectionAt(sections, innerHeight / 2);
      link.setAttribute("href", languageAddress(address, here, isStopped()));
      // Only for this click: a copied link says nothing about stopped motion.
      setTimeout(() => link.setAttribute("href", address));
    };
    link.addEventListener("click", prepare);
    link.addEventListener("auxclick", (event) => {
      if (event.button === 1) prepare(event);
    });
  }
}
