/**
 * The one HTML template for all pages. Runs in the build only.
 *
 * @typedef {object} PageParts
 * @property {string} lang
 * @property {Record<string, any>} text one language file
 * @property {string} logo the Founder's logo with its name, as an SVG file
 * @property {string[]} outlines the mark seen from the opening's cameras
 */

const ESCAPES = { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" };

/** Plain text, for attributes, title and the link preview. */
function plain(text) {
  return text
    .replace(/[&<>"]/g, (sign) => ESCAPES[sign])
    .replaceAll("\u2011", "-");
}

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
    .join("");
}

/** The call action. Without a number it leads to the contact section (BR-04). */
function action(text) {
  return `<a class="action" href="#contact">${visible(text.action.contact)}</a>`;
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
<html lang="${lang}">
  <head>
    <meta charset="utf-8">
    <meta http-equiv="Content-Security-Policy" content="default-src 'self'; object-src 'none'; base-uri 'none'; form-action 'none'">
    <meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">
    <title>RTF Technologies: ${plain(opening.offer)}</title>
    <meta name="description" content="${plain(text.description)}">
    <meta name="theme-color" content="#070708">
    <link rel="icon" href="assets/favicon.ico" sizes="32x32">
    <link rel="icon" href="assets/rtf-icon.svg" type="image/svg+xml">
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
        ${logo.trim()}
        ${action(text)}
      </div>
    </header>
    <div class="bar">${action(text)}</div>

    <main>
      <section class="section opening" id="opening" data-section data-position="0">
        <div class="text">
          <h1 class="offer">${visible(opening.offer)}</h1>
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
      <div class="flight flight-0"></div>

      <section class="services" id="services" aria-labelledby="services-title">
        <h2 class="for-screen-readers" id="services-title">${visible(services.title)}</h2>
        <section class="section" id="web" aria-labelledby="web-title" data-section data-position="1">
          <div class="text">
            <h3 class="title" id="web-title" tabindex="-1" data-title>${visible(services.web.title)}</h3>
            <p>${visible(services.web.text)}</p>
          </div>
        </section>
      </section>

      <section class="section contact" id="contact" aria-labelledby="contact-title" data-section>
        <div class="text">
          <h2 class="title" id="contact-title" tabindex="-1" data-title>${visible(contact.title)}</h2>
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
