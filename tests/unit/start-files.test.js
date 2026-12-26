import assert from "node:assert/strict";
import { existsSync } from "node:fs";
import { mkdtemp, readFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { buildSite } from "../../tools/build.mjs";

const read = (name) =>
  readFile(new URL(`../../${name}`, import.meta.url), "utf8");
const COMMANDS = ["LOCALHOST.cmd", "TELEFONDA-BAX.cmd"];
const isAscii = (text) => !/[^\0-\x7f]/.test(text);

test("every file for Windows has its line endings, and none has a lone LF", async () => {
  for (const name of [...COMMANDS, "OXU-MENI.txt"]) {
    const text = await read(name);
    assert.ok(text.endsWith("\r\n"), name);
    assert.doesNotMatch(text, /(^|[^\r])\n/, name);
  }
});

test("cmd files start without a byte order mark; Notepad gets one", async () => {
  for (const name of COMMANDS) {
    assert.ok((await read(name)).startsWith("@echo off"), name);
  }
  assert.ok((await read("OXU-MENI.txt")).startsWith("\ufeffRTF"));
});

test("cmd files need no UTF-8 before chcp, so nor while the server runs", async () => {
  for (const name of COMMANDS) {
    const [before, after] = (await read(name)).split("chcp 65001 >nul");
    assert.ok(isAscii(before), name);
    assert.ok(!isAscii(after), name);
    assert.match(before, /node "%~dp0tools\\serve\.mjs"/, name);
  }
});

test("the messages have no sign that cmd.exe would read as a command", async () => {
  for (const name of COMMANDS) {
    const messages = (await read(name)).match(/(?<=^ *echo ).*$/gm);
    assert.ok(messages.length > 10, name);
    for (const line of messages) assert.doesNotMatch(line, /[()&|<>^%!]/, line);
  }
});

test("only TELEFONDA-BAX.cmd opens the server to the network", async () => {
  const [local, phone] = await Promise.all(COMMANDS.map(read));
  assert.doesNotMatch(local, /--phone/);
  // Otherwise the two files are the same.
  assert.equal(
    phone.replace(" --phone", "").replace(/^title .*$/m, ""),
    local.replace(/^title .*$/m, ""),
  );
});

test("SAYTI-AC.html looks for files that the build really writes", async () => {
  const folder = await mkdtemp(join(tmpdir(), "rtf-start-"));
  await buildSite(join(folder, "site"));
  const html = await read("SAYTI-AC.html");
  const paths = new Set(html.match(/site\/[\w./-]+/g));
  assert.equal(paths.size, 2);
  for (const path of paths) assert.ok(existsSync(join(folder, path)), path);
  await rm(folder, { recursive: true });
});
