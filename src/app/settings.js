/**
 * Reads `site/settings.js` (`architecture.md`, section 4). Used by the page and
 * by the tools. Whatever stands in the file, nothing here throws.
 *
 * @typedef {{ az: string, en: string, ru: string }} Localised
 *
 * @typedef {object} Values Only what is filled in and accepted.
 * @property {string} [telefon] `+` and digits
 * @property {string} [whatsapp] the same
 * @property {string} [email]
 * @property {Partial<Localised>} [unvan] only the languages filled in
 * @property {Partial<Localised>} [is_saatlari]
 * @property {string[]} sosial
 * @property {string} [sayt_unvani] the site's folder, with a slash at the end
 *
 * @typedef {object} Problem A rejected entry. It counts as empty (BR-14).
 * @property {string} entry its name in the file; "file" for the file itself, "name" for
 *   an entry that does not exist
 * @property {"count" | "unreadable" | "wrong" | "too-many" | "too-long" | "missing" | "unknown"} reason
 * @property {string | number} [part] the language, the number of the link, or the
 *   name that does not exist
 */

const LANGUAGES = ["az", "en", "ru"];
const ENTRIES = [
  "telefon",
  "whatsapp",
  "email",
  "unvan",
  "is_saatlari",
  "sosial",
  "sayt_unvani",
  "ingilis_yoxlanilib",
  "rus_yoxlanilib",
  "yoxlama",
];
const MOST_LINKS = 4;
const LONGEST_TEXT = 120;
const LONGEST_EMAIL = 254;

/** Comes out differently if the file was saved in an old encoding. */
const ENCODING_CHECK = "Əə";

/** Without what copying brings along unseen, such as a mark for direction. */
const clean = (text) =>
  text
    .replace(/\p{Cf}/gu, "")
    .replace(/\s+/g, " ")
    .trim();

const isBlank = (value) =>
  value === undefined ||
  value === null ||
  (typeof value === "string" && clean(value) === "");

/**
 * "How a number is read" in `requirements.md`. What fits no line there is never
 * dialled.
 * @param {unknown} value
 * @returns {{ number: string } | { reason: "count" | "unreadable" }}
 */
export function readNumber(value) {
  // A number without quotation marks has lost its first zero, or worse.
  if (typeof value !== "string") return { reason: "unreadable" };
  const typed = clean(value).replace(/[ \-()]/g, "");
  if (!/^\+?\d+$/.test(typed)) return { reason: "unreadable" };

  const international = typed.match(/^(?:\+|00)(.*)$/)?.[1];
  const digits =
    international ?? (/^994\d{9}$/.test(typed) ? typed : undefined);
  if (digits !== undefined) {
    const own = digits.startsWith("994");
    const right = own
      ? digits.length === 12
      : digits.length >= 10 && digits.length <= 15;
    if (!right) return { reason: "count" };
    return /^(994)?[1-9]/.test(digits) && !(own && digits[3] === "0")
      ? { number: `+${digits}` }
      : { reason: "unreadable" };
  }
  const local = typed.replace(/^0/, "");
  if (local.length !== 9) return { reason: "count" };
  return local[0] === "0"
    ? { reason: "unreadable" }
    : { number: `+994${local}` };
}

const LABEL = "[a-z0-9](?:[a-z0-9-]*[a-z0-9])?";
const EMAIL = new RegExp(
  `^[a-z0-9_+-]+(?:\\.[a-z0-9_+-]+)*@(?:${LABEL}\\.)+[a-z][a-z0-9-]*[a-z0-9]$`,
  "i",
);

/** In full, without a user name before the host: browsers would repair more. */
const ADDRESS = /^https?:\/\/[^\s/\\@?#]+\.[^\s/\\@?#]+([/?#][^\s\\]*)?$/i;

/** A complete web address, or undefined. */
function readAddress(value) {
  if (typeof value !== "string") return undefined;
  const typed = clean(value);
  if (!ADDRESS.test(typed)) return undefined;
  try {
    return new URL(typed);
  } catch {
    return undefined;
  }
}

/** The folder in which the pages stand, whichever of them was typed. */
function siteFolder(url) {
  const path = url.pathname.replace(/[^/]*\.html?$/i, "");
  return `${url.origin}${path.endsWith("/") ? path : `${path}/`}`;
}

/**
 * The full address of a page. The Azerbaijani one is the main address.
 * @param {string} site `values.sayt_unvani`
 * @param {string} file
 */
export function pageAddress(site, file) {
  return file === "index.html" ? site : site + file;
}

/**
 * @param {any} raw `window.RTF_SETTINGS`
 * @returns {{ values: Values, problems: Problem[] }}
 */
export function readSettings(raw) {
  try {
    return readEntries(raw);
  } catch {
    return noFile();
  }
}

const noFile = () => ({
  values: { sosial: [] },
  problems: [{ entry: "file", reason: "missing" }],
});

function readEntries(raw) {
  if (typeof raw !== "object" || raw === null || Array.isArray(raw)) {
    return noFile();
  }
  const values = { sosial: [] };
  const problems = [];

  for (const entry of ["telefon", "whatsapp"]) {
    if (isBlank(raw[entry])) continue;
    const { number, reason } = readNumber(raw[entry]);
    if (number) values[entry] = number;
    else problems.push({ entry, reason });
  }

  if (!isBlank(raw.email)) {
    const email = typeof raw.email === "string" ? clean(raw.email) : "";
    if (email.length <= LONGEST_EMAIL && EMAIL.test(email)) {
      values.email = email;
    } else {
      problems.push({ entry: "email", reason: "wrong" });
    }
  }

  if (!isBlank(raw.sosial)) {
    const links = Array.isArray(raw.sosial) ? [...raw.sosial] : [raw.sosial];
    const filled = links.filter((link) => !isBlank(link));
    filled.slice(0, MOST_LINKS).forEach((link, index) => {
      const url = readAddress(link);
      if (url) values.sosial.push(url.href);
      else {
        const part = filled.length > 1 ? index + 1 : undefined;
        problems.push({ entry: "sosial", reason: "wrong", part });
      }
    });
    if (filled.length > MOST_LINKS) {
      problems.push({ entry: "sosial", reason: "too-many" });
    }
  }

  for (const entry of ["unvan", "is_saatlari"]) {
    if (isBlank(raw[entry])) continue;
    // A single text instead of three is the Azerbaijani one.
    const texts =
      typeof raw[entry] === "object" ? raw[entry] : { az: raw[entry] };
    const read = {};
    for (const part of LANGUAGES) {
      const text = texts[part];
      if (isBlank(text)) continue;
      if (typeof text !== "string") {
        problems.push({ entry, reason: "unreadable", part });
      } else if ([...clean(text)].length > LONGEST_TEXT) {
        problems.push({ entry, reason: "too-long", part });
      } else {
        read[part] = clean(text);
      }
    }
    if (Object.keys(read).length > 0) values[entry] = read;
    if (typeof raw[entry] === "object") {
      problems.push(...unknownNames(texts, LANGUAGES));
    }
  }

  if (!isBlank(raw.sayt_unvani)) {
    const url = readAddress(raw.sayt_unvani);
    if (url) values.sayt_unvani = siteFolder(url);
    else problems.push({ entry: "sayt_unvani", reason: "wrong" });
  }

  for (const entry of ["ingilis_yoxlanilib", "rus_yoxlanilib"]) {
    if (!isBlank(raw[entry]) && typeof raw[entry] !== "boolean") {
      problems.push({ entry, reason: "wrong" });
    }
  }
  if (raw.yoxlama !== ENCODING_CHECK) {
    problems.push({ entry: "yoxlama", reason: "wrong" });
  }
  problems.push(...unknownNames(raw, ENTRIES));
  return { values, problems };
}

/** A changed name, such as `Telefon`, would else lose its entry in silence. */
function unknownNames(object, known) {
  return Object.keys(object)
    .filter((name) => !known.includes(name) && !isBlank(object[name]))
    .map((name) => ({ entry: "name", reason: "unknown", part: name }));
}
