import assert from "node:assert/strict";
import {
  chmod,
  copyFile,
  mkdir,
  mkdtemp,
  readdir,
  readFile,
  readlink,
  rm,
  writeFile,
} from "node:fs/promises";
import { spawn } from "node:child_process";
import { get } from "node:http";
import { connect, createServer } from "node:net";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { after, before, test } from "node:test";
import { pathToFileURL } from "node:url";
import {
  findFile,
  homeAddresses,
  startServer,
  withStatusLine,
} from "../../tools/serve.mjs";
import { linkFile, linkFolder } from "./links.js";

let folder;
let site;
before(async () => {
  folder = await mkdtemp(join(tmpdir(), "rtf-serve-"));
  site = join(folder, "site");
  await mkdir(site);
  await mkdir(join(folder, "site-2"));
  await writeFile(join(site, "index.html"), "page");
  await writeFile(join(folder, "secret.html"), "secret");
  await writeFile(join(folder, "site-2/secret.html"), "secret");
});
after(() => rm(folder, { recursive: true }));

test("only files inside the site are found", async () => {
  assert.ok(await findFile(site, "/"));
  assert.ok(await findFile(site, "/index.html?view=3d"));
  for (const address of [
    "/../secret.html",
    "/%2e%2e/secret.html",
    "/..%2fsecret.html",
    "/..%5csecret.html",
    "/../site-2/secret.html",
    "/missing.html",
    "/%",
    "/index.html%00",
  ]) {
    assert.equal(await findFile(site, address), undefined, address);
  }
});

test("a link to a folder does not lead out of the site", async () => {
  await linkFolder(join(folder, "site-2"), join(site, "link"));
  assert.equal(await findFile(site, "/link/secret.html"), undefined);
});

test("a link to a file does not lead out of the site", async (t) => {
  const link = join(site, "link.html");
  if (!(await linkFile(t, join(folder, "secret.html"), link))) return;
  assert.equal(await findFile(site, "/link.html"), undefined);
});

test("only GET and HEAD are answered", async () => {
  const { url, close } = await startServer({ root: site, port: 0 });
  const address = url.replace("localhost", "127.0.0.1");
  assert.equal(await (await fetch(address)).text(), "page");
  assert.equal((await fetch(address, { method: "HEAD" })).status, 200);
  assert.equal((await fetch(address, { method: "POST" })).status, 405);
  assert.equal((await fetch(`${address}none.html`)).status, 404);
  await close();
});

/** Files of the site that this process holds open. Linux only. */
async function openFiles() {
  const links = await Promise.all(
    (await readdir("/proc/self/fd")).map((fd) =>
      readlink(`/proc/self/fd/${fd}`).catch(() => ""),
    ),
  );
  return links.filter((path) => path.startsWith(site));
}

test(
  "a download that breaks off leaves no file open (SEC-1)",
  { skip: process.platform !== "linux" && "reads /proc" },
  async () => {
    // Larger than what the network buffers, so that the file is still being read.
    await writeFile(join(site, "large.js"), Buffer.alloc(30_000_000));
    const { url, close } = await startServer({ root: site, port: 0 });
    const address = `${url.replace("localhost", "127.0.0.1")}large.js`;
    let openMeanwhile = 0;
    for (let round = 0; round < 20; round++) {
      await new Promise((done, failed) => {
        const request = get(address, (response) => {
          response.once("data", async () => {
            openMeanwhile = Math.max(openMeanwhile, (await openFiles()).length);
            response.destroy();
            done();
          });
        });
        request.once("error", failed);
      });
    }
    assert.ok(openMeanwhile > 0, "the test saw the file open");
    const patience = Date.now() + 3000;
    while ((await openFiles()).length && Date.now() < patience) {
      await new Promise((done) => setTimeout(done, 20));
    }
    assert.deepEqual(await openFiles(), []);
    assert.equal((await fetch(url)).status, 200);
    await close();
  },
);

test(
  "many requests at once on one connection leave no file open (SEC-1)",
  { skip: process.platform !== "linux" && "reads /proc" },
  async () => {
    await writeFile(join(site, "large.js"), Buffer.alloc(30_000_000));
    const { url, close } = await startServer({ root: site, port: 0 });
    const { port } = new URL(url);
    const request = "GET /large.js HTTP/1.1\r\nHost: localhost\r\n\r\n";
    for (let round = 0; round < 3; round++) {
      await new Promise((done) => {
        // Reads nothing, and leaves by itself unless the server is quicker.
        const visitor = connect(port, "127.0.0.1", () => {
          visitor.write(request.repeat(200));
          setTimeout(() => visitor.destroy(), 200);
        });
        visitor.pause();
        visitor.on("error", () => {});
        visitor.once("close", done);
      });
    }
    await new Promise((done) => setTimeout(done, 300));
    assert.equal((await openFiles()).length, 0);
    assert.equal((await fetch(url)).status, 200);
    await close();
  },
);

test("ordinary visitors are never cut off, one request after the other or side by side", async () => {
  const { url, close } = await startServer({ root: site, port: 0 });
  for (let round = 0; round < 100; round++) {
    assert.equal(await (await fetch(url)).text(), "page");
  }
  const together = await Promise.all(
    Array.from({ length: 30 }, async () => (await fetch(url)).text()),
  );
  assert.deepEqual(new Set(together), new Set(["page"]));
  await close();
});

test("a port in use is passed over", async () => {
  const other = createServer();
  await new Promise((done) => other.listen(0, "127.0.0.1", done));
  const { port } = other.address();
  const { url, close } = await startServer({ root: site, port });
  assert.ok(Number(new URL(url).port) > port);
  assert.equal(await (await fetch(url)).text(), "page");
  await close();
  await new Promise((done) => other.close(done));
});

test("without the phone test there is no status line and no way in from the network", async () => {
  const { url, close } = await startServer({ root: site, port: 0 });
  assert.equal((await fetch(`${url}status-line.js`)).status, 404);
  assert.doesNotMatch(await (await fetch(url)).text(), /status-line/);
  // All of 127.x.x.x is this computer, but only a server for every address
  // answers at 127.0.0.2.
  await assert.rejects(fetch(url.replace("localhost", "127.0.0.2")));
  await close();
});

test("the phone test adds the status line to pages, and opens nothing else", async () => {
  await writeFile(
    join(site, "page.html"),
    '<body class="a"><p>text</p></body>',
  );
  const { url, close } = await startServer({
    root: site,
    port: 0,
    statusLine: true,
    network: true,
  });
  const network = url.replace("localhost", "127.0.0.2");
  assert.equal(
    await (await fetch(`${network}page.html`)).text(),
    '<body class="a"><script src="/status-line.js"></script><p>text</p></body>',
  );
  const script = await fetch(`${network}status-line.js`);
  assert.match(script.headers.get("content-type"), /^text\/javascript/);
  assert.match(await script.text(), /3D yüklənir/);
  for (const address of [
    "serve.mjs",
    "tools/status-line.js",
    "%2e%2e/tools/status-line.js",
    "scene-access.js",
  ]) {
    assert.equal((await fetch(network + address)).status, 404, address);
  }
  assert.equal((await fetch(network, { method: "POST" })).status, 405);
  await close();
});

test("text without <body> stays as it is", () => {
  assert.equal(withStatusLine("page"), "page");
});

test("the phone's address: Wi-Fi first, virtual networks last, nothing public", () => {
  const ip = (address, more) => ({
    address,
    family: "IPv4",
    internal: false,
    ...more,
  });
  assert.deepEqual(
    homeAddresses({
      "vEthernet (WSL)": [ip("172.20.0.1")],
      "Loopback Pseudo-Interface 1": [ip("127.0.0.1", { internal: true })],
      Ethernet: [ip("10.0.0.7"), ip("fe80::1", { family: "IPv6" })],
      "Ethernet 2": [ip("169.254.10.10")],
      Modem: [ip("85.132.1.1")],
      "Wi-Fi": [ip("192.168.1.20")],
    }),
    ["192.168.1.20", "10.0.0.7", "172.20.0.1"],
  );
  // The iPhone's hotspot
  assert.deepEqual(homeAddresses({ WLAN: [ip("172.20.10.2")] }), [
    "172.20.10.2",
  ]);
  assert.deepEqual(homeAddresses({}), []);
});

/** What the page needs for link previews: a title and a description. */
const PAGE = `<!doctype html>
<!-- Bu fayl avtomatik yaradılır. -->
<title>RTF Technologies</title>
<meta name="description" content="D">
<body>page</body>`;

const startPhoneTest = (interfaces) => startFile({ interfaces, phone: true });

/**
 * Starts the file as TELEFONDA-BAX.cmd (`phone`) or LOCALHOST.cmd does, on a
 * computer with this network.
 */
async function startFile({
  interfaces = {},
  phone = false,
  settings,
  tools = ["share-tags.mjs", "../src/app/settings.js"],
  readOnly = false,
}) {
  const app = await mkdtemp(join(folder, "app ə "));
  await mkdir(join(app, "tools"));
  await mkdir(join(app, "site"));
  await mkdir(join(app, "src/app"), { recursive: true });
  const page = join(app, "site/index.html");
  await writeFile(page, PAGE);
  if (settings !== undefined) {
    await writeFile(join(app, "site/settings.js"), settings);
  }
  for (const file of ["serve.mjs", "status-line.js", ...tools]) {
    await copyFile(
      new URL(`../../tools/${file}`, import.meta.url),
      join(app, "tools", file),
    );
  }
  await writeFile(
    join(app, "network.mjs"),
    `import os from "node:os";
    import { syncBuiltinESMExports } from "node:module";
    import { Server } from "node:net";
    os.networkInterfaces = () => (${JSON.stringify(interfaces)});
    syncBuiltinESMExports();
    // Any free port: others on this computer may hold the usual ones.
    const { listen } = Server.prototype;
    Server.prototype.listen = function (port, ...rest) {
      return listen.call(this, 0, ...rest);
    };`,
  );
  let user;
  if (readOnly) {
    await chmod(page, 0o444);
    // An administrator may write everywhere, so the server runs as nobody.
    if (process.getuid?.() === 0) {
      user = 65534;
      await chmod(folder, 0o755);
      await chmod(app, 0o755);
    }
  }
  const child = spawn(
    process.execPath,
    [
      "--import",
      pathToFileURL(join(app, "network.mjs")).href,
      join(app, "tools/serve.mjs"),
      ...(phone ? ["--phone"] : []),
    ],
    { uid: user, gid: user },
  );
  let errors = "";
  child.stderr.on("data", (data) => (errors += data));
  const message = await new Promise((done, failed) => {
    child.stdout.once("data", (data) => done(String(data)));
    child.once("exit", () => failed(new Error(errors)));
  });
  return {
    message,
    errors: () => errors,
    readPage: () => readFile(page, "utf8"),
    stop: () => child.kill(),
  };
}

test("a phone test in a home network shows its address and is open to it", async () => {
  const { message, stop } = await startPhoneTest({
    "Wi-Fi": [{ address: "192.168.1.20", family: "IPv4", internal: false }],
  });
  try {
    const port = message.match(/http:\/\/192\.168\.1\.20:(\d+)/)[1];
    const page = await fetch(`http://127.0.0.2:${port}/`);
    assert.match(await page.text(), /status-line/);
  } finally {
    stop();
  }
});

test("without a home network the status line is there for this computer only", async () => {
  // A public address alone is no home network (SEC-2).
  const { message, stop } = await startPhoneTest({
    Modem: [{ address: "85.132.1.1", family: "IPv4", internal: false }],
  });
  try {
    const url = message.match(/http:\/\/localhost:\d+\//)[0];
    assert.doesNotMatch(message, /85\.132/);
    assert.match(await (await fetch(url)).text(), /status-line/);
    await assert.rejects(fetch(url.replace("localhost", "127.0.0.2")));
  } finally {
    stop();
  }
});

// BR-20. "Tags" is what the page has after the start.
const FILLED = `window.RTF_SETTINGS = { sayt_unvani: "https://example.com" };`;
const URL_TAG = '<meta property="og:url" content="https://example.com/">';
for (const phone of [false, true]) {
  const name = phone ? "TELEFONDA-BAX" : "LOCALHOST";
  for (const [state, options, { tags = false, warns = false }] of [
    ["without settings.js", {}, {}],
    [
      "with a damaged settings.js",
      { settings: 'window.RTF_SETTINGS = { sayt_unvani: "https://exa' },
      {},
    ],
    [
      "with an address, but no share picture",
      { settings: FILLED },
      { tags: true },
    ],
    [
      "with an address and locked pages",
      { settings: FILLED, readOnly: true },
      { warns: true },
    ],
    ["with locked pages and nothing to write", { readOnly: true }, {}],
    [
      "without the file that writes the address",
      { settings: FILLED, tools: [] },
      { warns: true },
    ],
  ]) {
    test(`${name} starts ${state}`, async (t) => {
      if (options.readOnly && process.platform === "win32") {
        return t.skip("Windows has other rights");
      }
      const server = await startFile({ phone, ...options });
      try {
        const url = server.message.match(/http:\/\/localhost:\d+\//)[0];
        const sent = await (await fetch(url)).text();
        assert.match(sent, /page<\/body>/);
        assert.equal(sent.includes(URL_TAG), tags);
        assert.equal((await server.readPage()).includes(URL_TAG), tags);
        assert.doesNotMatch(sent, /og:image/);
        if (warns) assert.match(server.errors(), /Sayt ünvanı .* yazılmadı/);
        else assert.equal(server.errors(), "");
      } finally {
        server.stop();
      }
    });
  }
}
