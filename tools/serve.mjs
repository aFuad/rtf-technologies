/**
 * The local server. Only Node's own modules, so that the Founder installs
 * nothing but Node.js.
 *
 *   node tools/serve.mjs          site/ on this computer only (LOCALHOST.cmd)
 *   node tools/serve.mjs --phone  with the status line, and open to the home
 *                                 network if there is one (TELEFONDA-BAX.cmd)
 */
import { spawn } from "node:child_process";
import { createReadStream, existsSync, realpathSync } from "node:fs";
import { readFile, realpath, stat } from "node:fs/promises";
import { createServer } from "node:http";
import { networkInterfaces } from "node:os";
import { extname, join, resolve, sep } from "node:path";
import { pipeline } from "node:stream/promises";
import { fileURLToPath, pathToFileURL } from "node:url";

const SITE = fileURLToPath(new URL("../site", import.meta.url));

/** The one file outside the site, and the one address that leads to it. */
const STATUS_LINE = fileURLToPath(new URL("status-line.js", import.meta.url));
const STATUS_LINE_ADDRESS = "/status-line.js";

/** So many ports are tried, one after the other. */
const PORTS_TO_TRY = 20;
/** Taken, or kept back by Windows for itself. */
const PORT_NOT_FREE = ["EADDRINUSE", "EACCES"];

/** A phone uses about six at a time. */
const MOST_CONNECTIONS = 100;
/** A visitor who takes nothing for so long is cut off, in milliseconds. */
const IDLE_LIMIT = 60_000;

const TYPES = {
  ".html": "text/html; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".svg": "image/svg+xml",
  ".ico": "image/x-icon",
  ".woff2": "font/woff2",
  ".avif": "image/avif",
  ".png": "image/png",
  ".jpg": "image/jpeg",
};

/**
 * The file for an address, or undefined if it is not inside `root`.
 * @param {string} root
 * @param {string} address the path and query of the request
 */
export async function findFile(root, address) {
  try {
    const base = await realpath(resolve(root));
    let path = decodeURIComponent(address.split(/[?#]/)[0]);
    if (path.includes("\0")) return undefined;
    if (path.endsWith("/")) path += "index.html";
    // Links are followed first, so that none leads out of the folder.
    const file = await realpath(join(base, path));
    if (!file.startsWith(base + sep) || !TYPES[extname(file)]) return undefined;
    return (await stat(file)).isFile() ? file : undefined;
  } catch {
    return undefined;
  }
}

/** The page with the status line as the first thing in its body. */
export function withStatusLine(html) {
  return html.replace(
    /<body[^>]*>/,
    (body) => `${body}<script src="${STATUS_LINE_ADDRESS}"></script>`,
  );
}

async function answer(request, response, root, statusLine) {
  if (request.method !== "GET" && request.method !== "HEAD") {
    response.writeHead(405, { Allow: "GET, HEAD" }).end();
    return;
  }
  const file =
    statusLine && request.url === STATUS_LINE_ADDRESS
      ? STATUS_LINE
      : await findFile(root, request.url);
  if (!file) {
    response.writeHead(404).end();
    return;
  }
  const type = extname(file);
  const page =
    statusLine && type === ".html"
      ? withStatusLine(await readFile(file, "utf8"))
      : undefined;
  response.writeHead(200, {
    "Content-Type": TYPES[type],
    "Cache-Control": "no-store",
    "X-Content-Type-Options": "nosniff",
  });
  if (request.method === "HEAD" || page !== undefined) {
    response.end(page);
    return;
  }
  // Unlike pipe(), this closes the file also when the visitor breaks off.
  await pipeline(createReadStream(file), response);
}

function listen(server, port, host) {
  return new Promise((done, failed) => {
    server.once("error", failed);
    server.listen(port, host, () => {
      server.off("error", failed);
      done();
    });
  });
}

/**
 * Serves `root` on this computer, with `network` also to every device that can
 * reach it, and with `statusLine` puts that line into every page. Takes the next
 * free port from `port` on.
 * @param {object} options
 * @param {string} options.root
 * @param {number} [options.port]
 * @param {boolean} [options.statusLine]
 * @param {boolean} [options.network]
 * @returns {Promise<{ url: string, close: () => Promise<void> }>}
 */
export async function startServer({
  root,
  port = 4173,
  statusLine = false,
  network = false,
}) {
  const server = createServer((request, response) => {
    // Nobody is left to tell: the visitor has gone, or the file has.
    answer(request, response, root, statusLine).catch(() => response.destroy());
  });
  server.maxConnections = MOST_CONNECTIONS;
  server.timeout = IDLE_LIMIT;
  // One request per connection. Several at once would each open a file, and the
  // answers that wait their turn never learn that the visitor has left. No
  // browser sends them, so whoever does is cut off.
  server.maxRequestsPerSocket = 1;
  server.on("dropRequest", (request, socket) => socket.destroy());
  const host = network ? "0.0.0.0" : "127.0.0.1";
  for (let next = port; ; next++) {
    try {
      await listen(server, next, host);
      break;
    } catch (error) {
      const last = next === port + PORTS_TO_TRY - 1;
      if (last || !PORT_NOT_FREE.includes(error.code)) throw error;
    }
  }
  return {
    url: `http://localhost:${server.address().port}/`,
    close: () =>
      new Promise((done) => {
        server.close(() => done());
        server.closeAllConnections();
      }),
  };
}

const PRIVATE = /^(10|192\.168|172\.(1[6-9]|2\d|3[01]))\./;
const WIRELESS = /wi-?fi|wlan|wireless|беспроводн/i;
const VIRTUAL =
  /virtual|vethernet|vmware|vmnet|vbox|wsl|docker|vpn|tap|tun|tailscale|zerotier|hamachi|bluetooth/i;

/**
 * This computer's addresses in home networks, the likeliest first.
 * @param {ReturnType<typeof networkInterfaces>} interfaces
 */
export function homeAddresses(interfaces) {
  const rank = (name) => (VIRTUAL.test(name) ? 2 : WIRELESS.test(name) ? 0 : 1);
  return Object.entries(interfaces)
    .sort(([a], [b]) => rank(a) - rank(b))
    .flatMap(([, addresses]) => addresses)
    .filter(
      ({ address, family, internal }) =>
        family === "IPv4" && !internal && PRIVATE.test(address),
    )
    .map(({ address }) => address);
}

/** Without a home network: only this computer, to learn why the 3D is missing. */
function noNetworkMessage(url) {
  return `
  Kompüter ev şəbəkəsinə qoşulmayıb, telefon sayta baxa bilməz.

  Telefon üçün: kompüteri öz Wi-Fi şəbəkənizə qoşun,
  bu pəncərəni bağlayın və TELEFONDA-BAX.cmd faylını yenidən açın.

  Yoxlama sətrini yalnız bu kompüterdə görmək üçün
  bu ünvanı onun öz brauzerində yazın:

      ${url}

  Dayandırmaq üçün pəncərəni bağlayın.
`;
}

function phoneMessage(addresses, port) {
  const [first, ...others] = addresses.map((ip) => `http://${ip}:${port}`);
  return `
  Bu ünvanı telefonun brauzerində yazın, http:// ilə birlikdə:

      ${first}
${
  others.length
    ? `
  Açılmasa, bunu yoxlayın:

${others.map((address) => `      ${address}`).join("\n")}
`
    : ""
}
  - Telefon kompüterlə eyni Wi-Fi-da olmalıdır.
  - Windows soruşsa, yalnız özəl (Private) şəbəkəyə icazə verin.
  - Alınmasa, OXU-MENI.txt faylının 6-cı hissəsinə baxın.

  Sınaq bitənə qədər bu pəncərəni açıq saxlayın.
  Açıq olanda eyni Wi-Fi-dakı hər kəs bu ünvanla sayta baxa bilər.
  Dayandırmaq üçün pəncərəni bağlayın.
`;
}

function localMessage(url) {
  return `
  Sayt işləyir. Ünvanı:

      ${url}

  Brauzer özü açılmasa, bu ünvanı brauzerdə yazın.

  Sayta baxdığınız müddətdə bu pəncərəni açıq saxlayın.
  Dayandırmaq üçün pəncərəni bağlayın.
`;
}

/** Only on Windows, where the Founder is. The address is in the window too. */
function openBrowser(url) {
  if (process.platform !== "win32") return;
  spawn("cmd.exe", ["/c", "start", "", url], { stdio: "ignore" }).on(
    "error",
    () => {},
  );
}

/**
 * Puts the site's address into the pages (BR-20). Loaded only here: whatever is
 * missing or locked, the site has to open all the same.
 */
async function updateShareTags() {
  try {
    const { writeShareTags } = await import("./share-tags.mjs");
    await writeShareTags(SITE);
  } catch (error) {
    console.error(`
  Sayt ünvanı səhifələrə yazılmadı. Sayt işləyir, amma keçid
  önizləməsi hazır deyil. Yoxlayın: qovluq ZIP-dən bütöv çıxarılıb?
  Qovluğun içindəki faylları dəyişmək olur?

  ${error.message}
`);
  }
}

async function main(phone) {
  if (!existsSync(join(SITE, "index.html"))) {
    console.error(`
  Saytın faylları tapılmadı: "site" qovluğu yoxdur və ya boşdur.

  Qovluğu ZIP-dən yenidən, bütöv çıxarın və bu faylı oradan açın.
`);
    process.exitCode = 1;
    return;
  }
  await updateShareTags();
  try {
    if (!phone) {
      const { url } = await startServer({ root: SITE });
      console.log(localMessage(url));
      openBrowser(url);
      return;
    }
    // Asked first: without a home network nothing is opened to any network.
    const addresses = homeAddresses(networkInterfaces());
    const network = addresses.length > 0;
    const { url } = await startServer({
      root: SITE,
      statusLine: true,
      network,
    });
    console.log(
      network
        ? phoneMessage(addresses, new URL(url).port)
        : noNetworkMessage(url),
    );
  } catch (error) {
    console.error(`
  Saytı işə salmaq alınmadı.

  Kompüteri yenidən başladın və bir də yoxlayın. Kömək etməsə,
  bu pəncərənin şəklini bizə göndərin.

  ${error.message}
`);
    process.exitCode = 1;
  }
}

// realpath, because Node.js follows links to the folder and argv does not.
if (
  process.argv[1] &&
  import.meta.url === pathToFileURL(realpathSync(process.argv[1])).href
) {
  main(process.argv.includes("--phone"));
}
