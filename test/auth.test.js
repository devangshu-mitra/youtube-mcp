import test from "node:test";
import assert from "node:assert/strict";
import { isExpired } from "../lib/auth.js";

test("token with no expiresAt is treated as expired", () => {
  assert.equal(isExpired({}), true);
});

test("token expiring in the future is not expired", () => {
  assert.equal(isExpired({ expiresAt: Date.now() + 60 * 60 * 1000 }), false);
});

test("token within the 60s safety margin counts as expired", () => {
  assert.equal(isExpired({ expiresAt: Date.now() + 30_000 }), true);
});

test("token already in the past is expired", () => {
  assert.equal(isExpired({ expiresAt: Date.now() - 1000 }), true);
});
