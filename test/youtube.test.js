import test from "node:test";
import assert from "node:assert/strict";
import { buildQuery } from "../lib/youtube.js";

test("sets scalar params and skips undefined/null", () => {
  const q = buildQuery({ part: "snippet", mine: true, pageToken: undefined, foo: null });
  assert.equal(q.get("part"), "snippet");
  assert.equal(q.get("mine"), "true");
  assert.equal(q.has("pageToken"), false);
  assert.equal(q.has("foo"), false);
});

test("coerces numbers to strings", () => {
  const q = buildQuery({ maxResults: 25 });
  assert.equal(q.get("maxResults"), "25");
});
