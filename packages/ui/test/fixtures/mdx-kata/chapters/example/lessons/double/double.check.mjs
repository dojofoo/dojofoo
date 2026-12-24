import { test } from "node:test";
import assert from "node:assert/strict";
import { double } from "./double.mjs";

test("double returns twice its input", () => {
  assert.equal(double(4), 8);
  assert.equal(double(-3), -6);
  assert.equal(double(0), 0);
});
