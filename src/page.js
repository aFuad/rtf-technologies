/**
 * The one HTML template for all pages. Runs in the build only.
 *
 * @typedef {object} PageParts
 * @property {string} lang
 * @property {Record<string, any>} text one language file
 * @property {string} logo the Founder's logo with its name, as an SVG file
 * @property {string[]} outlines the mark seen from the opening's cameras
 */

/** Every page: its language, its file and the language's own name. */
export const LANGUAGES = [
  { lang: "az", file: "index.html", name: "Azərbaycan" },
  { lang: "en", file: "en.html", name: "English" },
  { lang: "ru", file: "ru.html", name: "Русский" },
];

/** The services in the order of the visit. Each has its text under this name. */
const SERVICES = ["web", "ai", "design", "it"];

/**
 * On the long page the idea in words stands inside the climb. Switched off, it
 * stands before it, and the page grows by a whole window: ask first, because it
 * is then longer than US-10/AC-10 allows (`architecture.md`, "Text in the
 * climb").
 */
const IDEA_IN_CLIMB = true;

const ESCAPES = { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" };

/** Plain text, for attributes, title and the link preview. */
function plain(text) {
  return text
    .replace(/[&<>"]/g, (sign) => ESCAPES[sign])
    .replaceAll("\u2011", "-");
}

/** What the name stands for. English on every page; its spaces do not break. */
const MEANING = "Road\u00a0To\u00a0Future";

/**
 * Text on the page. The typeface has no non-breaking hyphen (U+2011), so the
 * word gets an ordinary one and may not break instead.
 */
function visible(text) {
  return text
    .split(/(\S*\u2011\S*)/)
    .map((part) =>
      part.includes("\u2011")
        ? `<span class="nowrap">${plain(part)}</span>`
        : plain(part),
    )
    .join("")
    .replaceAll(MEANING, `<span lang="en">${MEANING}</span>`);
}

/** The call action. Without a number it leads to the contact section (BR-04). */
function action(text) {
  return `<a class="action" href="#contact">${visible(text.action.contact)}</a>`;
}

/** `data-name` keeps the width of the bold name free (`base.css`). */
function languageLink({ lang, file, name }, current) {
  return `<a class="language" href="${file}" lang="${lang}" data-name="${name}"${
    lang === current ? ' aria-current="page"' : ""
  }>${name}</a>`;
}

/** One stop of the visit. The opening is position 0. */
function service(id, index, { title, text }) {
  return `<section class="section" id="${id}" aria-labelledby="${id}-title" data-section data-position="${index + 1}">
          <div class="text">
            <h3 class="title" id="${id}-title" tabindex="-1" data-title>${visible(title)}</h3>
            <p>${visible(text)}</p>
          </div>
        </section>`;
}

/**
 * The flight that leaves a position. Its length comes from `stops.js`.
 * @param {number} position
 * @param {string} [content] what scrolls by meanwhile
 */
function flight(position, content = "") {
  return `<div class="flight flight-${position}">${content}</div>`;
}

/** US-12. It belongs to the last service's stop, so it has no position. */
function begin({ title, lead, items, price }) {
  return `<section class="section begin" id="begin" aria-labelledby="begin-title" data-section>
        <div class="text">
          <h2 class="title" id="begin-title" tabindex="-1" data-title>${visible(title)}</h2>
          <p>${visible(lead)}</p>
          <ol class="numbered" role="list">
            ${items.map((item) => `<li>${visible(item)}</li>`).join("\n            ")}
          </ol>
          <p>${visible(price)}</p>
        </div>
      </section>`;
}

/** US-13. Without 3D the opening's picture stands behind it: city and logo. */
function idea({ title, name, company }) {
  return `<section class="section idea" id="idea" aria-labelledby="idea-title" data-section data-picture="0">
        <div class="text">
          <h2 class="title" id="idea-title" tabindex="-1" data-title>${visible(title)}</h2>
          <p>${visible(name)}</p>
          <p>${visible(company)}</p>
        </div>
      </section>`;
}

function contactRow({ label, placeholder }) {
  return `<dt>${visible(label)}</dt>
          <dd>${visible(placeholder)}</dd>`;
}

/** @param {PageParts} parts */
export function renderPage({ lang, text, logo, outlines }) {
  const { opening, services, contact, motion } = text;
  return `<!doctype html>
<!-- Bu fayl avtomatik yaradılır. Onu əl ilə dəyişməyin: növbəti yığılmada dəyişiklik itəcək. -->
<html lang="${lang}"${text.reviewNote ? " data-note" : ""}>
  <head>
    <meta charset="utf-8">
    <meta http-equiv="Content-Security-Policy" content="default-src 'self'; object-src 'none'; base-uri 'none'; form-action 'none'">
    <meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">
    <title>RTF Technologies: ${plain(opening.offer)}</title>
    <meta name="description" content="${plain(text.description)}">
    <meta name="theme-color" content="#070708">
    <link rel="icon" href="assets/favicon.ico" sizes="32x32">
    <link rel="icon" href="assets/rtf-icon.svg" type="image/svg+xml">
    <script src="settings.js"></script>
    <script src="assets/start.js"></script>
    <link rel="stylesheet" href="assets/site.css">
    <script src="assets/app.js" defer></script>
  </head>
  <body>
    <div class="scene" aria-hidden="true"><canvas></canvas></div>
    <div class="picture" aria-hidden="true">
      <svg class="outline" viewBox="-500 -500 1000 1000">${outlines
        .map((path, index) => `<path class="outline-${index}" d="${path}"/>`)
        .join("")}</svg>
    </div>

    <a class="skip" href="#services">${visible(text.skip)}</a>
    <header class="header">
      <div class="header-row">
        <div class="header-logo">${logo.trim()}</div>
        ${action(text)}
        <nav class="languages" aria-label="${plain(text.languages)}">
          ${LANGUAGES.map((page) => languageLink(page, lang)).join("\n          ")}
        </nav>${
          text.reviewNote
            ? `
        <p class="review-note">${visible(text.reviewNote)}</p>`
            : ""
        }
      </div>
    </header>

    <main>
      <div class="bar">${action(text)}</div>
      <section class="section opening" id="opening" data-section data-position="0">
        <div class="text">
          <h1 class="offer"><span class="motto">${visible(opening.motto)}</span> <span class="offer-line">${visible(opening.offer)}</span></h1>
          <div class="opening-links">
            ${action(text)}
            <a class="more" href="#services"><span class="more-line">${visible(opening.services)} <span class="arrow" aria-hidden="true">↓</span></span></a>
          </div>
        </div>
      </section>
      <button class="stop" type="button" data-stop="${plain(motion.stop)}" data-resume="${plain(motion.resume)}">
        <svg class="stop-icon" viewBox="0 0 16 20" aria-hidden="true"><path class="icon-pause" d="M1 0H6V20H1ZM10 0H15V20H10Z"/><path class="icon-play" d="M0 0L16 10L0 20Z"/></svg>
        <span class="stop-label">${visible(motion.stop)}</span>
      </button>
      ${flight(0)}

      <section class="services" id="services" aria-labelledby="services-title">
        <h2 class="for-screen-readers" id="services-title">${visible(services.title)}</h2>
        ${SERVICES.flatMap((id, index) => [
          ...(index > 0 ? [flight(index)] : []),
          service(id, index, services[id]),
        ]).join("\n        ")}
      </section>

      ${begin(text.start)}
      ${
        IDEA_IN_CLIMB
          ? flight(SERVICES.length, idea(text.idea))
          : `${idea(text.idea)}\n      ${flight(SERVICES.length)}`
      }

      <section class="section contact" id="contact" aria-labelledby="contact-title" data-section data-position="${SERVICES.length + 1}">
        <div class="text">
          <h2 class="title" id="contact-title" tabindex="-1" data-title>${visible(contact.title)}</h2>
          <p class="write" data-write hidden>${visible(contact.write)}</p>
          <dl>
          ${contact.rows.map(contactRow).join("\n          ")}
          </dl>
        </div>
      </section>
    </main>
  </body>
</html>
`;
}
