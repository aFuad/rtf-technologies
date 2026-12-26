/**
 * Makes the picture that messengers show with a link (`ux-spec.md`, S-05): the
 * logo beside the city from above. No other words, so one serves all languages.
 *
 *   node tools/share-picture.mjs --out <file.jpg>
 *
 * Only the assembly task (F5) puts it into `src/images/`.
 */
import { writeFile } from "node:fs/promises";
import { resolve } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import sharp from "sharp";
import { openScene } from "./still.mjs";

const SIZE = { width: 1200, height: 630 };
const LOGO = fileURLToPath(
  new URL("../src/images/rtf-logo-white.svg", import.meta.url),
);
const LOGO_WIDTH = 404;
const LOGO_LEFT = 66;

async function main(args) {
  const index = args.indexOf("--out");
  if (index === -1 || !args[index + 1]) throw new Error("--out needs a file");
  const scene = await openScene();
  try {
    const drawn = await scene.draw({
      ...SIZE,
      view: {
        ...SIZE,
        top: 0,
        kind: "desktop",
        nearlySquare: false,
        cameraSet: "wide",
      },
      position: 0,
      enlarge: 2,
    });
    const city = await sharp(drawn)
      .removeAlpha()
      .resize(SIZE.width, SIZE.height)
      .toBuffer();
    const { data: logo, info } = await sharp(LOGO, { density: 288 })
      .resize({ width: LOGO_WIDTH })
      .png()
      .toBuffer({ resolveWithObject: true });
    const picture = await sharp(city)
      .composite([
        {
          input: logo,
          left: LOGO_LEFT,
          top: Math.round((SIZE.height - info.height) / 2),
        },
      ])
      .jpeg({ quality: 84, mozjpeg: true, chromaSubsampling: "4:4:4" })
      .toBuffer();
    await writeFile(resolve(args[index + 1]), picture);
    console.log(`Share picture: ${(picture.length / 1000).toFixed(1)} KB`);
  } finally {
    await scene.close();
  }
}

if (
  process.argv[1] &&
  import.meta.url === pathToFileURL(process.argv[1]).href
) {
  main(process.argv.slice(2)).catch((error) => {
    console.error(error.message ?? error);
    process.exitCode = 1;
  });
}
