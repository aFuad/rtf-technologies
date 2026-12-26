/**
 * The Founder notice (BR-14 to BR-16; texts in `ux-spec.md`, S-04): why
 * something is missing. Only on the Founder's own computer, always in
 * Azerbaijani, whatever the page's language.
 */
import { pageAddress, readSettings } from "./settings.js";

const OWN_HOSTS = ["localhost", "127.0.0.1", "[::1]"];

/**
 * Whether the page is open on the Founder's own computer.
 * @param {{ protocol: string, hostname: string }} address
 */
export function isOwnComputer({ protocol, hostname }) {
  return protocol === "file:" || OWN_HOSTS.includes(hostname);
}

const NO_GRAPHICS =
  "3D göstərilmir: brauzer 3D qrafikanı işə sala bilmədi. Brauzerdə qrafik sürətləndirməni yandırın.";
const TOO_SLOW =
  "3D göstərilmir: bu kompüterdə yavaş işlədi. Digər proqramları bağlayın və ya başqa kompüterdə yoxlayın.";

/** By `data-reason`. "stopped" is missing on purpose: the visitor knows why. */
const STILL_TEXTS = {
  "reduced-motion":
    "3D göstərilmir: Windows-da animasiya effektləri söndürülüb. Onları Windows parametrlərində yandırın.",
  "no-webgl": NO_GRAPHICS,
  software: NO_GRAPHICS,
  "context-lost": NO_GRAPHICS,
  "load-failed":
    "3D göstərilmir: faylı yüklənmədi. Qovluğun tam köçürüldüyünü və ZIP-dən çıxarıldığını yoxlayın.",
  timeout: TOO_SLOW,
  "too-slow": TOO_SLOW,
};
/** The checks that `?view=3d` skips. For other reasons the link would not help. */
const SKIPPED = ["reduced-motion", "software", "too-slow"];

const ENTRY_NAMES = {
  telefon: "Telefon",
  whatsapp: "WhatsApp",
  sosial: "Sosial şəbəkə",
  unvan: "Ünvan",
  is_saatlari: "İş saatları",
  ingilis_yoxlanilib: "İngilis dili yoxlanılıb",
  rus_yoxlanilib: "Rus dili yoxlanılıb",
};
const PART_NAMES = { az: "", en: " (ingiliscə)", ru: " (rusca)" };

const PREVIEW_TEXT =
  "Keçid önizləməsi: sayt ünvanı hələ səhifələrə yazılmayıb. LOCALHOST.cmd faylını bir dəfə açın, sonra saytı yükləyin.";

/**
 * Why an entry was rejected, and its correct form.
 * @param {import("./settings.js").Problem} problem
 */
export function problemText({ entry, reason, part }) {
  switch (entry) {
    case "file":
      return "settings.js faylı oxunmadı. Dırnaq və vergülləri yoxlayın. O vaxta qədər əlaqə yerləri boş görünür.";
    case "name":
      return `“${part.slice(0, 30)}” adlı yer yoxdur. İki nöqtədən əvvəlki adları dəyişməyin, hamısı kiçik hərflədir.`;
    case "yoxlama":
      return "Parametr faylında hərflər pozulub. Faylı Notepad-da UTF-8 kimi yadda saxlayın.";
    case "email":
      return "E-poçt: ünvan düz deyil. Belə yazın: ad@sayt.az.";
    case "sayt_unvani":
      return "Sayt ünvanı: ünvan düz deyil. https:// ilə başlayan tam ünvanı yazın.";
  }
  if (reason === "too-many") {
    return "Sosial şəbəkələr: ən çoxu 4 keçid göstərilir. Artığını silin.";
  }
  const name = ENTRY_NAMES[entry];
  switch (entry) {
    case "telefon":
    case "whatsapp":
      return `${name}: ${
        reason === "count" ? "rəqəmlərin sayı düz deyil" : "nömrə oxunmadı"
      }. Belə yazın: +994 və 9 rəqəm.`;
    case "sosial":
      return `${name}${part ? ` ${part}` : ""}: keçid düz deyil. https:// ilə başlayan tam ünvanı yazın.`;
    case "unvan":
    case "is_saatlari":
      return `${name}${PART_NAMES[part]}: ${
        reason === "too-long"
          ? "mətn çox uzundur. Ən çoxu 120 işarə yazın."
          : "mətn oxunmadı. Onu dırnaq içində yazın."
      }`;
    default:
      return `${name}: yalnız true və ya false yazın.`;
  }
}

/** What the settings file gives the notice to say. */
function settingsNews() {
  const { values, problems } = readSettings(window.RTF_SETTINGS);
  const site = values.sayt_unvani;
  const page = document.querySelector(".language[aria-current]");
  const written = document.querySelector('meta[property="og:url"]')?.content;
  const missing =
    site && written !== pageAddress(site, page.getAttribute("href"));
  return {
    entries: problems.map(problemText),
    preview: missing ? PREVIEW_TEXT : undefined,
  };
}

/**
 * What the notice says, or undefined when there is nothing to say.
 * @param {object} state
 * @param {string} [state.reason] `data-reason`
 * @param {boolean} [state.forced] opened with `?view=3d` already
 * @param {string[]} [state.entries] one text for each rejected entry
 * @param {string} [state.preview] the text about link previews
 * @returns {{ title: string, items: { text: string, offer3d?: boolean }[] } | undefined}
 */
export function noticeText({ reason, forced, entries = [], preview }) {
  const still = STILL_TEXTS[reason];
  const parts = [
    entries.length > 0 && `${entries.length} məlumat qəbul edilmədi`,
    still && "3D göstərilmir",
    preview && "keçid önizləməsi hazır deyil",
  ].filter(Boolean);
  if (!parts.length) return undefined;
  return {
    title: `Yalnız siz görürsünüz: ${parts.join(", ")}.`,
    items: [
      ...entries.map((text) => ({ text })),
      ...(still
        ? [{ text: still, offer3d: !forced && SKIPPED.includes(reason) }]
        : []),
      ...(preview ? [{ text: preview }] : []),
    ],
  };
}

/** So long a screen reader needs to notice a new live region. */
const ANNOUNCE_AFTER = 100;

function create(name, className, ...content) {
  const element = document.createElement(name);
  element.className = className;
  element.append(...content);
  return element;
}

/**
 * Prepares the notice. At a visitor's address nothing is ever added.
 *
 * It takes its place above the page at once. The opening gives up that height
 * (`--notice-height`, `opening.css`), on phones only the closed notice's.
 *
 * @param {() => void} onResize its height has changed
 */
export function createNotice(onResize) {
  const page = document.body;
  const skip = document.querySelector(".skip");
  const forced =
    new URLSearchParams(location.search).get("view") === "3d" || undefined;
  let dismissed = !isOwnComputer(location);
  let state = dismissed ? {} : { forced, ...settingsNews() };
  let notice;
  let open = false;

  const title = create("p", "notice-title");
  const details = create("button", "notice-button", "Ətraflı");
  const close = create("button", "notice-button", "Bağla");
  const list = create("ul", "notice-list");
  details.type = close.type = "button";
  list.id = "notice-list";
  details.setAttribute("aria-controls", list.id);

  function showList() {
    list.hidden = !open;
    details.textContent = open ? "Gizlət" : "Ətraflı";
    details.setAttribute("aria-expanded", open);
  }

  function itemOf({ text, offer3d }) {
    const item = create("li", "", text);
    if (offer3d) {
      const link = create("a", "", "3D-ni yenə də göstər");
      link.href = "?view=3d";
      item.append(" ", link);
    }
    return item;
  }

  details.addEventListener("click", () => {
    open = !open;
    showList();
    onResize();
  });
  close.addEventListener("click", (event) => {
    dismissed = true;
    notice.remove();
    notice = undefined;
    // Only for the keyboard: the skip link shows itself when it has the focus.
    if (event.detail === 0) skip.focus({ preventScroll: true });
    onResize();
  });

  /** Puts the present state into the page. */
  function show() {
    const text = noticeText(state);
    if (dismissed || !text) return false;
    title.textContent = text.title;
    list.replaceChildren(...text.items.map(itemOf));
    if (!notice) {
      const row = create("div", "notice-row", title, details, close);
      notice = create("div", "notice", row, list);
      notice.lang = "az";
      notice.setAttribute("role", "status");
      showList();
      skip.before(notice);
      // Read aloud is only what changes after the region is there.
      setTimeout(
        () => title.replaceChildren(title.textContent),
        ANNOUNCE_AFTER,
      );
    }
    return true;
  }

  // What the settings file says is known now. The page is measured after this.
  show();

  return {
    /** How far down it reaches, measured from the top of the page. */
    get height() {
      return notice ? notice.getBoundingClientRect().bottom + scrollY : 0;
    },
    /** The height that the opening gives up. Call it before measuring the page. */
    fit(isPhone) {
      if (!notice) {
        page.style.removeProperty("--notice-height");
        return;
      }
      const extra = isPhone && open ? list.getBoundingClientRect().height : 0;
      page.style.setProperty("--notice-height", `${this.height - extra}px`);
    },
    /**
     * @param {Omit<Parameters<typeof noticeText>[0], "forced">} news what has
     *   changed; the rest stays
     */
    tell(news) {
      state = { ...state, ...news };
      if (show()) onResize();
    },
  };
}
