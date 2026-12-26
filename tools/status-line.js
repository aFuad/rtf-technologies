/**
 * The status line of the phone test (BR-19): tells on a phone what is running.
 * `serve.mjs` adds this script as the first thing in the body of each page that
 * it sends during a phone test. It never enters site/.
 *
 * It only looks: `data-view` and `data-reason` on `<html>` say what is shown,
 * and once a second the scene's `inspect.state()` gives the numbers. Words and
 * line breaks are in `ux-spec.md`, S-06.
 *
 * It sets its height as `--page-top` in the style of `<html>`. `view.js` notices
 * that by itself and tells the scene.
 */
(() => {
  const LINE_HEIGHT = 18;
  const PADDING = 4;
  const PAUSE = 1000;

  const LEVELS = { high: "yüksək", medium: "orta", low: "aşağı" };
  const NO_GRAPHICS = "3D qrafika işləmir";
  const REASONS = {
    "reduced-motion": "hərəkət telefonda azaldılıb",
    "no-webgl": NO_GRAPHICS,
    software: NO_GRAPHICS,
    "context-lost": NO_GRAPHICS,
    "load-failed": "3D faylı yüklənmədi",
    timeout: "3D gec yükləndi",
    "too-slow": "3D yavaş işlədi",
    stopped: "hərəkəti siz dayandırdınız",
  };

  const root = document.documentElement;
  let scene; // what RTFScene.start returned
  let last; // the scene's last state while the 3D was shown

  /**
   * Keeps what `RTFScene.start` returns and hands it on untouched. Someone else
   * may already wait for `RTFScene` in the same way (`scene-access.js`): then
   * their part runs first and this one goes around the result.
   */
  function watchStart() {
    const earlier = Object.getOwnPropertyDescriptor(window, "RTFScene");
    let own;
    Object.defineProperty(window, "RTFScene", {
      configurable: true,
      get: () => (earlier?.get ? earlier.get.call(window) : own),
      set(value) {
        earlier?.set?.call(window, value);
        const start = value.start;
        value.start = function (...options) {
          scene = start.apply(this, options);
          return scene;
        };
        own = value;
      },
    });
  }

  /** Cut off, never rounded up: 29.46 must not read as 29,5. */
  function number(value, decimals) {
    if (!Number.isFinite(value) || value <= 0) return "–";
    const factor = 10 ** decimals;
    const cut = Math.floor(value * factor) / factor;
    return cut.toFixed(decimals).replace(".", ",");
  }

  function lines() {
    const { view, reason } = root.dataset;
    // Read here, because a scene that has given up is already gone.
    if (view === "3d" && scene) last = scene.inspect.state();
    if (view !== "3d" && !reason) return ["3D yüklənir"];

    const why = `Səbəb: ${REASONS[reason]}`;
    if (!last) return ["3D başlamadı", why];

    const { now, average, lowestFlight, flights } = last.frames;
    const quality = `Keyfiyyət: ${LEVELS[last.level]}`;
    const numbers = [
      `Saniyədə ${number(now, 0)} kadr · Ortalama: ${number(average, 1)}`,
      `Ən yavaş uçuş: ${number(lowestFlight, 1)} · Uçuş sayı: ${flights}`,
    ];
    return view === "3d"
      ? [`3D işləyir · ${quality}`, ...numbers]
      : ["3D yoxdur", why, `Son ölçü · ${quality}`, ...numbers];
  }

  const strip = document.createElement("div");
  strip.id = "status-line";
  strip.lang = "az";
  // Set one by one: the page's security policy forbids a style attribute.
  const side = (name) =>
    `max(var(--space-4), env(safe-area-inset-${name}, 0px))`;
  Object.assign(strip.style, {
    position: "fixed",
    zIndex: "var(--layer-fixed)",
    inset: "0 0 auto",
    boxSizing: "border-box",
    height: "var(--page-top)",
    padding: `${PADDING}px ${side("right")} ${PADDING}px ${side("left")}`,
    background: "var(--color-surface-raised)",
    color: "var(--color-text)",
    fontSize: "var(--text-size-status)",
    lineHeight: `${LINE_HEIGHT}px`,
    whiteSpace: "pre",
  });

  function show() {
    const content = lines();
    const text = content.join("\n");
    if (strip.textContent === text) return;
    strip.textContent = text;
    const height = `${content.length * LINE_HEIGHT + 2 * PADDING}px`;
    if (root.style.getPropertyValue("--page-top") !== height) {
      root.style.setProperty("--page-top", height);
    }
  }

  watchStart();
  show();
  document.body.prepend(strip);
  setInterval(show, PAUSE);
  // A new state is shown at once, not up to a second later.
  new MutationObserver(show).observe(root, {
    attributes: true,
    attributeFilter: ["data-view", "data-reason", "data-level"],
  });
})();
