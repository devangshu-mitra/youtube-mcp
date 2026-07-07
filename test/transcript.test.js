import test from "node:test";
import assert from "node:assert/strict";
import {
  buildTimedtextUrl,
  decodeHtmlEntities,
  parseTimedtextXml,
  pickTrack,
  TIMEDTEXT_BASE,
} from "../lib/transcript.js";

// ---------------------------------------------------------------------------
// buildTimedtextUrl
// ---------------------------------------------------------------------------

test("buildTimedtextUrl includes videoId and lang params", () => {
  const url = buildTimedtextUrl("dQw4w9WgXcQ", "en");
  const parsed = new URL(url);
  assert.equal(parsed.origin + parsed.pathname, TIMEDTEXT_BASE);
  assert.equal(parsed.searchParams.get("v"), "dQw4w9WgXcQ");
  assert.equal(parsed.searchParams.get("lang"), "en");
});

test("buildTimedtextUrl defaults lang to en", () => {
  const url = buildTimedtextUrl("abc123");
  assert.equal(new URL(url).searchParams.get("lang"), "en");
});

// ---------------------------------------------------------------------------
// decodeHtmlEntities
// ---------------------------------------------------------------------------

test("decodes named entities: &amp; &lt; &gt; &quot; &apos;", () => {
  assert.equal(decodeHtmlEntities("&amp;"), "&");
  assert.equal(decodeHtmlEntities("&lt;"), "<");
  assert.equal(decodeHtmlEntities("&gt;"), ">");
  assert.equal(decodeHtmlEntities("&quot;"), '"');
  assert.equal(decodeHtmlEntities("&apos;"), "'");
});

test("decodes decimal numeric entity &#39; (apostrophe)", () => {
  assert.equal(decodeHtmlEntities("it&#39;s"), "it's");
});

test("decodes hex numeric entity &#x27;", () => {
  assert.equal(decodeHtmlEntities("it&#x27;s"), "it's");
});

test("decodes mixed entities in a realistic caption string", () => {
  const input = "He said &quot;don&#39;t &amp; won&#39;t&quot;";
  assert.equal(decodeHtmlEntities(input), `He said "don't & won't"`);
});

test("leaves plain text unchanged", () => {
  assert.equal(decodeHtmlEntities("Hello world"), "Hello world");
});

// ---------------------------------------------------------------------------
// parseTimedtextXml
// ---------------------------------------------------------------------------

test("returns empty string for empty body", () => {
  assert.equal(parseTimedtextXml(""), "");
  assert.equal(parseTimedtextXml("   "), "");
});

test("parses a single <text> element", () => {
  const xml = `<?xml version="1.0" encoding="utf-8"?><transcript><text start="0" dur="2">Hello world</text></transcript>`;
  assert.equal(parseTimedtextXml(xml), "Hello world");
});

test("joins multiple <text> elements with spaces", () => {
  const xml = `<transcript>
    <text start="0" dur="2">First</text>
    <text start="2" dur="2">Second</text>
    <text start="4" dur="2">Third</text>
  </transcript>`;
  assert.equal(parseTimedtextXml(xml), "First Second Third");
});

test("decodes HTML entities inside <text> elements", () => {
  const xml = `<transcript><text start="0" dur="2">it&#39;s &amp; that&#39;s</text></transcript>`;
  assert.equal(parseTimedtextXml(xml), "it's & that's");
});

test("strips residual inline markup inside <text> elements", () => {
  const xml = `<transcript><text start="0" dur="2"><font color="#ffffff">Hello</font></text></transcript>`;
  assert.equal(parseTimedtextXml(xml), "Hello");
});

test("trims whitespace within each text element", () => {
  const xml = `<transcript><text start="0" dur="2">  trimmed  </text></transcript>`;
  assert.equal(parseTimedtextXml(xml), "trimmed");
});

test("skips blank text elements", () => {
  const xml = `<transcript>
    <text start="0" dur="1">   </text>
    <text start="1" dur="2">Real content</text>
  </transcript>`;
  assert.equal(parseTimedtextXml(xml), "Real content");
});

// ---------------------------------------------------------------------------
// pickTrack
// ---------------------------------------------------------------------------

test("returns null for empty tracks array", () => {
  assert.equal(pickTrack([]), null);
});

test("returns the only track when one exists regardless of language", () => {
  const track = { snippet: { language: "fr", trackKind: "standard" } };
  assert.deepEqual(pickTrack([track], "en"), track);
});

test("prefers manual track over asr for the same language", () => {
  const asr = { snippet: { language: "en", trackKind: "asr" } };
  const manual = { snippet: { language: "en", trackKind: "standard" } };
  assert.deepEqual(pickTrack([asr, manual], "en"), manual);
});

test("returns asr track when it is the only match for requested language", () => {
  const asr = { snippet: { language: "en", trackKind: "asr" } };
  const fr = { snippet: { language: "fr", trackKind: "standard" } };
  assert.deepEqual(pickTrack([asr, fr], "en"), asr);
});

test("falls back to first track when no track matches requested language", () => {
  const fr = { snippet: { language: "fr", trackKind: "standard" } };
  const de = { snippet: { language: "de", trackKind: "standard" } };
  assert.deepEqual(pickTrack([fr, de], "en"), fr);
});

// ---------------------------------------------------------------------------
// getVideoTranscript - integration-style tests
//
// These test the full flow by injecting stubs via the opts parameter.
// No real network or OAuth is needed.
// ---------------------------------------------------------------------------

test("returns noTranscript when captions.list returns empty items", async (t) => {
  const fakeYtGet = async () => ({ items: [] });

  const { getVideoTranscript } = await import("../lib/transcript.js?nocaptions");
  const result = await getVideoTranscript("noCapVideo", "en", { youtubeGet: fakeYtGet });

  assert.equal(result.noTranscript, true);
  assert.ok(result.reason, "should include a reason string");
});

test("returns transcript text when captions exist and timedtext responds", async (t) => {
  const fakeXml = `<transcript>
    <text start="0" dur="2">Hello from the transcript</text>
    <text start="2" dur="2">Second line here</text>
  </transcript>`;

  const fakeYtGet = async () => ({
    items: [{ snippet: { language: "en", trackKind: "standard" } }],
  });
  const fakeFetch = async (url) => {
    assert.ok(url.includes("timedtext"), "should call the timedtext endpoint");
    return {
      ok: true,
      text: async () => fakeXml,
    };
  };

  const { getVideoTranscript } = await import("../lib/transcript.js?withcaptions");
  const result = await getVideoTranscript("capVideo", "en", { youtubeGet: fakeYtGet, fetch: fakeFetch });

  assert.equal(result.noTranscript, undefined);
  assert.equal(result.transcript, "Hello from the transcript Second line here");
  assert.equal(result.lang, "en");
});

test("decodes HTML entities in real transcript content", async (t) => {
  const fakeXml = `<transcript>
    <text start="0" dur="3">it&#39;s &amp; that&#39;s all</text>
  </transcript>`;

  const fakeYtGet = async () => ({
    items: [{ snippet: { language: "en", trackKind: "asr" } }],
  });
  const fakeFetch = async () => ({
    ok: true,
    text: async () => fakeXml,
  });

  const { getVideoTranscript } = await import("../lib/transcript.js?entities");
  const result = await getVideoTranscript("entityVideo", "en", { youtubeGet: fakeYtGet, fetch: fakeFetch });

  assert.equal(result.transcript, "it's & that's all");
});

test("returns noTranscript when timedtext returns non-ok HTTP status", async (t) => {
  const fakeYtGet = async () => ({
    items: [{ snippet: { language: "en", trackKind: "asr" } }],
  });
  const fakeFetch = async () => ({ ok: false, status: 404 });

  const { getVideoTranscript } = await import("../lib/transcript.js?http404");
  const result = await getVideoTranscript("someVideo", "en", { youtubeGet: fakeYtGet, fetch: fakeFetch });

  assert.equal(result.noTranscript, true);
  assert.ok(result.reason.includes("404"));
});

test("returns noTranscript when timedtext returns empty body", async (t) => {
  const fakeYtGet = async () => ({
    items: [{ snippet: { language: "en", trackKind: "asr" } }],
  });
  const fakeFetch = async () => ({ ok: true, text: async () => "" });

  const { getVideoTranscript } = await import("../lib/transcript.js?emptyxml");
  const result = await getVideoTranscript("emptyVideo", "en", { youtubeGet: fakeYtGet, fetch: fakeFetch });

  assert.equal(result.noTranscript, true);
  assert.ok(result.reason.includes("empty"));
});

// Found live 2026-07-07: after enough repeated timedtext calls in a short
// window, YouTube returns HTTP 429 ("Sorry...") instead of the usual 200 -
// confirmed independently outside this tool. Without a distinct signal,
// a 429 and a genuine "no captions" result are indistinguishable to a
// caller, which risks a nightly batch wrongly concluding a whole batch of
// videos has no captions when they're actually just being throttled.
test("returns rateLimited (not noTranscript) when timedtext returns HTTP 429", async (t) => {
  const fakeYtGet = async () => ({
    items: [{ snippet: { language: "en", trackKind: "asr" } }],
  });
  const fakeFetch = async () => ({ ok: false, status: 429, text: async () => "Sorry..." });

  const { getVideoTranscript } = await import("../lib/transcript.js?ratelimited");
  const result = await getVideoTranscript("throttledVideo", "en", { youtubeGet: fakeYtGet, fetch: fakeFetch });

  assert.equal(result.rateLimited, true);
  assert.equal(result.noTranscript, undefined);
  assert.ok(result.reason.includes("429"));
});

test("returns noTranscript when captions.list throws (e.g. 403 on rare videos)", async (t) => {
  const fakeYtGet = async () => { throw new Error("HTTP 403 Forbidden"); };
  const fakeFetch = async () => { throw new Error("should not reach timedtext"); };

  const { getVideoTranscript } = await import("../lib/transcript.js?captionserr");
  const result = await getVideoTranscript("forbiddenVideo", "en", { youtubeGet: fakeYtGet, fetch: fakeFetch });

  assert.equal(result.noTranscript, true);
  assert.ok(result.reason.includes("403"));
});
