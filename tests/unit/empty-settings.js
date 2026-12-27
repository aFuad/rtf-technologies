import { createHash } from "node:crypto";
import { readFile } from "node:fs/promises";

/**
 * SHA-256 of the empty `site/settings.js`, the same as in `tools/pack.mjs`.
 * After a change of the file's explanations, make sure that every entry is
 * empty before changing both.
 */
const EMPTY_SETTINGS =
  "f6c9794fa0de12221ca5eb54770625b0f747d5cfb39f56b64cc309fe8a8ab168";

/**
 * The text of the empty settings file, for tests that run it. Any other content
 * is refused: `node:vm` does not hold code in it, which could do everything on
 * this computer. Run only what this returns, never the file read again.
 * @param {Buffer} bytes
 */
export function emptySettings(bytes) {
  const hash = createHash("sha256").update(bytes).digest("hex");
  if (hash !== EMPTY_SETTINGS) {
    throw new Error(
      "site/settings.js is not the empty file, so the tests do not run it: look for contact details or code in it",
    );
  }
  // Without the byte order mark.
  return bytes.toString("utf8").slice(1);
}

export const readRealSettings = () =>
  readFile(new URL("../../site/settings.js", import.meta.url));
