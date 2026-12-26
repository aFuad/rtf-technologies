/**
 * Puts the contact details into the page (BR-04 to BR-06, US-14). The page
 * itself has placeholders and the action "Əlaqə". Everything from the settings
 * file goes in as text, and links are only of the four kinds built here.
 */

/** Words that stand only beside a detail, so not in the page (`ux-spec.md`). */
const WORDS = {
  az: {
    call: "Zəng et",
    gap: ": ",
    whatsapp: "WhatsApp-da yaz: ",
    email: "E-poçt göndər: ",
  },
  en: {
    call: "Call",
    gap: " ",
    whatsapp: "Write on WhatsApp: ",
    email: "Send an email: ",
  },
  ru: {
    call: "Позвонить",
    gap: ": ",
    whatsapp: "Написать в WhatsApp: ",
    email: "Отправить письмо: ",
  },
};

const NETWORKS = {
  "instagram.com": "Instagram",
  "facebook.com": "Facebook",
  "fb.com": "Facebook",
  "tiktok.com": "TikTok",
  "linkedin.com": "LinkedIn",
  "youtube.com": "YouTube",
  "youtu.be": "YouTube",
  "t.me": "Telegram",
  "telegram.me": "Telegram",
  "x.com": "X",
  "twitter.com": "X",
  "threads.net": "Threads",
  "threads.com": "Threads",
  "behance.net": "Behance",
};

/** The network's name, or the site's address if we do not know it. */
export function networkName(link) {
  const host = new URL(link).hostname.replace(/^www\./, "");
  const known = Object.keys(NETWORKS).find(
    (name) => host === name || host.endsWith(`.${name}`),
  );
  return known ? NETWORKS[known] : host;
}

/** +994100000000 as +994 10 000 00 00. Other countries group differently. */
export function spaced(number) {
  return number.replace(/^\+994(\d\d)(\d{3})(\d\d)(\d\d)$/, "+994 $1 $2 $3 $4");
}

/** BR-09: a missing translation shows the Azerbaijani text. */
function localised(texts, lang) {
  if (texts?.[lang]) return [{ text: texts[lang] }];
  return texts?.az && [{ text: texts.az, lang: "az" }];
}

/**
 * What the contact section shows.
 * @typedef {{ text: string, href?: string, name?: string, external?: boolean, lang?: string }} Part
 *   `name` for screen readers, where it says more than the text;
 *   `lang` if the text is not in the language of the page
 *
 * @param {import("./settings.js").Values} values
 * @param {"az" | "en" | "ru"} lang
 * @returns {{ phone?: Part, canWrite: boolean, rows: (Part[] | "placeholder" | "gone")[] }}
 *   `rows` in the order of the page: phone, WhatsApp, email, social media,
 *   address, opening hours
 */
export function contactDetails(values, lang) {
  const words = WORDS[lang];
  const { telefon, whatsapp, email, sosial, unvan, is_saatlari } = values;
  const phone = telefon && {
    text: spaced(telefon),
    href: `tel:${telefon}`,
    name: words.call + words.gap + spaced(telefon),
  };
  const rows = [
    undefined,
    whatsapp && [
      {
        text: spaced(whatsapp),
        href: `https://wa.me/${whatsapp.slice(1)}`,
        name: words.whatsapp + spaced(whatsapp),
        external: true,
      },
    ],
    email && [
      {
        text: email,
        href: `mailto:${email.split("@").map(encodeURIComponent).join("@")}`,
        name: words.email + email,
      },
    ],
    sosial.length > 0 &&
      sosial.map((href) => ({ text: networkName(href), href, external: true })),
    localised(unvan, lang),
    localised(is_saatlari, lang),
  ];
  return {
    phone,
    canWrite: Boolean(phone && (whatsapp || email)),
    // BR-05: with a phone the page no longer waits for the other details.
    rows: rows.map((row) => row || (phone ? "gone" : "placeholder")),
  };
}

function create(name, className, ...content) {
  const element = document.createElement(name);
  if (className) element.className = className;
  element.append(...content);
  return element;
}

function linkOf({ text, href, name, external }) {
  const link = create("a", "contact-link", text);
  link.href = href;
  if (name) link.setAttribute("aria-label", name);
  if (external) link.rel = "noopener noreferrer";
  return link;
}

/** An email address breaks before the @, if it has to. */
function allowBreakBeforeAt(link) {
  const [name, domain] = link.textContent.split("@");
  link.replaceChildren(name, document.createElement("wbr"), `@${domain}`);
}

/** So far the hand may slip during a click, in px. */
const SLIP = 4;

/**
 * Whether a click on the number only ends a selection. Keyboard and screen
 * reader (`detail` 0) and a click without a drag always call.
 * @param {{ detail: number, clientX: number, clientY: number }} click
 * @param {{ clientX: number, clientY: number } | undefined} press where the
 *   button went down
 * @param {boolean} selected some of the number is selected
 */
export function endsSelection(click, press, selected) {
  if (!selected || !press || click.detail === 0) return false;
  const x = click.clientX - press.clientX;
  const y = click.clientY - press.clientY;
  return Math.hypot(x, y) > SLIP;
}

/** The mouse selects the number instead of dragging its link (US-02/AC-1). */
function letSelect(number) {
  // With `user-select: text` in contact.css: browsers need both.
  number.draggable = false;
  let press;
  number.addEventListener("pointerdown", (event) => (press = event));
  number.addEventListener("click", (event) => {
    const selection = getSelection();
    const selected =
      !selection.isCollapsed && selection.containsNode(number, true);
    if (endsSelection(event, press, selected)) event.preventDefault();
    press = undefined;
  });
}

/** Every call action on the page now calls (BR-04). */
function showOnActions({ href, name, text }, { call, gap }) {
  for (const action of document.querySelectorAll(".action")) {
    action.href = href;
    action.setAttribute("aria-label", name);
    action.toggleAttribute("data-call", true);
    action.replaceChildren(
      create(
        "span",
        "call",
        create("span", "call-word", call),
        create("span", "call-gap", gap),
        create("span", "call-number", text),
      ),
    );
  }
}

/** @param {import("./settings.js").Values} values */
export function startContact(values) {
  const { lang } = document.documentElement;
  const { phone, canWrite, rows } = contactDetails(values, lang);
  const list = document.querySelector(".contact dl");
  const places = [...list.querySelectorAll("dt")].map((label) => ({
    label,
    value: label.nextElementSibling,
  }));

  rows.forEach((row, index) => {
    const { label, value } = places[index];
    if (row === "placeholder") return;
    if (row === "gone") {
      label.remove();
      value.remove();
      return;
    }
    value.replaceChildren(
      ...row.map((part) => (part.href ? linkOf(part) : part.text)),
    );
    if (row[0].lang) value.lang = row[0].lang;
    const hasLinks = Boolean(row[0].href);
    label.toggleAttribute("data-links", hasLinks);
    value.toggleAttribute("data-links", hasLinks);
    if (row[0].href?.startsWith("mailto:")) {
      allowBreakBeforeAt(value.firstElementChild);
    }
  });
  if (!phone) return;

  if (!list.childElementCount) list.remove();
  const number = linkOf(phone);
  number.className = "contact-number";
  letSelect(number);
  document.querySelector("#contact-title").after(number);
  const write = document.querySelector("[data-write]");
  if (write) write.hidden = !canWrite;
  showOnActions(phone, WORDS[lang]);
}
