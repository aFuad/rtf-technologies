/**
 * Gives a browser test the scene's `inspect`. The test adds this script to the
 * browser before the page loads; it never enters site/.
 *
 * Afterwards `window.sceneAccess.scene` is what `RTFScene.start` returned.
 */
(() => {
  const access = (window.sceneAccess = { scene: undefined });
  let real;
  Object.defineProperty(window, "RTFScene", {
    configurable: true,
    get: () => real,
    set(value) {
      const start = value.start;
      value.start = (...args) => (access.scene = start(...args));
      real = value;
    },
  });
})();
