import assert from "node:assert/strict";
import { test } from "node:test";
import { isOwnComputer } from "../../src/app/notice.js";

test("only a folder and localhost are the Founder's own computer", () => {
  const own = (address) => isOwnComputer(new URL(address));
  for (const address of [
    "file:///C:/RTF%20sayt/site/index.html",
    "http://localhost:4173/",
    "http://127.0.0.1:4173/",
    "http://[::1]:4173/",
  ]) {
    assert.equal(own(address), true, address);
  }
  for (const address of [
    "http://192.168.1.20:4173/",
    "https://example.com/",
    "https://localhost.example.com/",
  ]) {
    assert.equal(own(address), false, address);
  }
});
