import assert from "node:assert/strict";
import { test } from "node:test";
import { staysHere } from "../../src/app/jumps.js";

test("only a plain click follows the link in this tab", () => {
  const plain = {
    ctrlKey: false,
    metaKey: false,
    shiftKey: false,
    altKey: false,
  };
  assert.equal(staysHere(plain), true);
  for (const key of Object.keys(plain)) {
    assert.equal(staysHere({ ...plain, [key]: true }), false, key);
  }
});
