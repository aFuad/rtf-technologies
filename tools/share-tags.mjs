/**
 * Writes the site's address into the pages for link previews (BR-20).
 * Messengers run no scripts, so it cannot wait until a page is opened.
 *
 * The local server calls this when it starts (`architecture.md`, section 4).
 * By hand: node tools/share-tags.mjs [folder of the site]
 */
import { existsSync, realpathSync } from "node:fs";
import { readFile, writeFile } from "node:fs/promises";
import { join, resolve } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { pageAddress, readSettings } from "../src/app/settings.js";

const SITE = fileURLToPath(new URL("../site", import.meta.url));
const PAGES = [
  { file: "index.html", locale: "az_AZ" },
  { file: "en.html", locale: "en_US" },
  { file: "ru.html", locale: "ru_RU" },
];
/** The share picture, 1200 x 630 (`ux-spec.md`, S-05). F5 puts it there. */
export const SHARE_PICTURE = "assets/share-picture.jpg";

/** The start of a page that our build has written, as in `build.mjs`. */
const GENERATED = /^<!doctype html>\s*<!-- Bu fayl avtomatik yaradılır\./;

const OLD_TAGS = /^[ \t]*<meta property="og:[^>]*>\r?\n/gm;
const DESCRIPTION =
  /^([ \t]*)<meta name="description" content="([^"]*)">(\r?\n)/m;

/** The file's text. Notepad can also save as UTF-16. */
function decode(bytes) {
  const encoding =
    bytes[0] === 0xff && bytes[1] === 0xfe
      ? "utf-16le"
      : bytes[0] === 0xfe && bytes[1] === 0xff
        ? "utf-16be"
        : "utf-8";
  return new TextDecoder(encoding).decode(bytes);
}

/**
 * The site's address from the settings file, or undefined.
 *
 * The file is a script, but here it is only read, never run: in a browser its
 * code can do little, on this computer it could do everything.
 * @param {string} source
 */
export function siteAddress(source) {
  // Strings first, because "https://" would look like the start of a comment.
  const code = source.replace(
    /("(?:[^"\\\n]|\\.)*"|'(?:[^'\\\n]|\\.)*')|\/\/.*|\/\*[\s\S]*?\*\//g,
    (match, string) => string ?? " ",
  );
  const [, , typed] =
    code.match(/[{,\s]["']?sayt_unvani["']?\s*:\s*(["'])([^"'\\\n]*)\1/) ?? [];
  return readSettings({ sayt_unvani: typed }).values.sayt_unvani;
}

/**
 * A page with the tags for this address, in place of older ones. Without an
 * address it has none.
 * @param {string} html
 * @param {{ site?: string, file: string, locale: string, picture: boolean }} page
 */
export function withShareTags(html, { site, file, locale, picture }) {
  const plain = html.replace(OLD_TAGS, "");
  if (!site) return plain;
  const escape = (text) =>
    text.replaceAll("&", "&amp;").replaceAll('"', "&quot;");
  // Both are escaped in the page already.
  const title = plain.match(/<title>([^<]*)<\/title>/)[1];
  return plain.replace(DESCRIPTION, (line, indent, description, end) => {
    const tags = {
      type: "website",
      site_name: "RTF Technologies",
      locale,
      title,
      description,
      url: escape(pageAddress(site, file)),
      ...(picture && {
        image: escape(site + SHARE_PICTURE),
        "image:width": 1200,
        "image:height": 630,
      }),
    };
    return (
      line +
      Object.entries(tags)
        .map(
          ([name, content]) =>
            `${indent}<meta property="og:${name}" content="${content}">${end}`,
        )
        .join("")
    );
  });
}

/**
 * Brings the pages in line with the settings file. Changes nothing if one of
 * them is not ours: the folder is then another one.
 * @param {string} [folder]
 */
export async function writeShareTags(folder = SITE) {
  const settings = join(folder, "settings.js");
  const site = existsSync(settings)
    ? siteAddress(decode(await readFile(settings)))
    : undefined;
  const picture = existsSync(join(folder, SHARE_PICTURE));
  const changes = [];
  for (const page of PAGES) {
    const path = join(folder, page.file);
    if (!existsSync(path)) continue;
    const before = await readFile(path, "utf8");
    if (!GENERATED.test(before)) {
      throw new Error(`Bu səhifə bizim saytın deyil: ${path}`);
    }
    const after = withShareTags(before, { ...page, site, picture });
    if (after !== before) changes.push([path, after]);
  }
  for (const [path, after] of changes) await writeFile(path, after);
}

if (
  process.argv[1] &&
  import.meta.url === pathToFileURL(realpathSync(process.argv[1])).href
) {
  await writeShareTags(process.argv[2] && resolve(process.argv[2]));
}
