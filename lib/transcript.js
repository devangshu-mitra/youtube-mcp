// Transcript fetching for YouTube videos - read-only, no modifications.
//
// Architecture note: this module deliberately uses TWO different mechanisms,
// which is intentional and worth understanding:
//
//   1. captions.list (official YouTube Data API v3, authenticated via OAuth)
//      - Used to check whether captions exist and to enumerate language tracks.
//      - Works fine for videos the authenticated user does NOT own (read-only
//        metadata access is permitted under youtube.readonly scope).
//
//   2. https://www.youtube.com/api/timedtext (YouTube's public caption endpoint)
//      - Used to fetch the actual caption text.
//      - NOT part of the Data API v3. No OAuth token needed or sent.
//      - The official captions.download endpoint only works for videos the
//        authenticated user OWNS/uploaded. Since every video this tool is
//        called against is a saved/liked video from other creators (not
//        Devangshu's own uploads), captions.download would reject with 403.
//        The timedtext endpoint is what YouTube's own video player uses
//        client-side, and is the mechanism used by every popular open-source
//        YouTube transcript library.
//
// This split is not a workaround - it reflects the actual API surface YouTube
// exposes for reading captions on videos you don't own.

import { youtubeGet } from "./youtube.js";

export const TIMEDTEXT_BASE = "https://www.youtube.com/api/timedtext";

// Build the timedtext URL for a given video ID and language code.
export function buildTimedtextUrl(videoId, lang = "en") {
  const url = new URL(TIMEDTEXT_BASE);
  url.searchParams.set("v", videoId);
  url.searchParams.set("lang", lang);
  return url.toString();
}

// Decode HTML entities that appear in caption XML:
//   &amp;  &lt;  &gt;  &quot;  &apos;  &#39;  &#NNN;  &#xHH;
export function decodeHtmlEntities(str) {
  return str
    .replace(/&#x([0-9a-fA-F]+);/g, (_, hex) => String.fromCodePoint(parseInt(hex, 16)))
    .replace(/&#([0-9]+);/g, (_, dec) => String.fromCodePoint(parseInt(dec, 10)))
    .replace(/&amp;/g, "&")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'");
}

// Parse the timedtext XML response body into plain concatenated text.
// Returns an empty string for an empty/whitespace-only body.
// Each <text> element is joined with a space; leading/trailing whitespace
// inside each element is trimmed.
export function parseTimedtextXml(xml) {
  const trimmed = xml.trim();
  if (!trimmed) return "";

  // Extract all <text ...>...</text> content (including CDATA-style content).
  // YouTube's timedtext XML uses simple text nodes, no nested elements.
  const parts = [];
  const re = /<text\b[^>]*>([\s\S]*?)<\/text>/g;
  let match;
  while ((match = re.exec(trimmed)) !== null) {
    const raw = match[1];
    // Strip any residual inline markup (e.g. <font color="...">, <b>, etc.)
    const stripped = raw.replace(/<[^>]+>/g, "");
    const decoded = decodeHtmlEntities(stripped).trim();
    if (decoded) parts.push(decoded);
  }
  return parts.join(" ");
}

// Check captions.list for this video via the official authenticated API.
// Returns the array of caption track items (may be empty).
export async function listCaptionTracks(videoId, ytGet = youtubeGet) {
  const data = await ytGet("/captions", { part: "snippet", videoId });
  return data.items ?? [];
}

// Find the best matching caption track for the requested language.
// Preference order: exact match → asr (auto-generated) for that lang → first track.
// Returns the track object or null if tracks is empty.
export function pickTrack(tracks, lang = "en") {
  if (!tracks.length) return null;
  const byLang = tracks.filter((t) => t.snippet?.language === lang);
  // Prefer a manually-created track over auto-generated (asr) if both exist.
  const manual = byLang.find((t) => t.snippet?.trackKind !== "asr");
  if (manual) return manual;
  if (byLang.length) return byLang[0];
  // No track for the requested language - fall back to the first available.
  return tracks[0];
}

// Top-level function called by the MCP tool handler.
// Returns { transcript: string } on success, or { noTranscript: true, reason: string }
// when no captions are available. Never throws for the "no captions" case.
//
// opts.youtubeGet - override the youtubeGet call (for testing).
// opts.fetch      - override the fetch call for timedtext (for testing).
export async function getVideoTranscript(videoId, lang = "en", opts = {}) {
  const ytGet = opts.youtubeGet ?? youtubeGet;
  const fetcher = opts.fetch ?? fetch;

  let tracks;
  try {
    const data = await ytGet("/captions", { part: "snippet", videoId });
    tracks = data.items ?? [];
  } catch (err) {
    // captions.list can 403 on embeddable-only videos even with youtube.readonly
    // in rare cases; treat as "no transcript" rather than crashing.
    return { noTranscript: true, reason: `captions.list error: ${err.message}` };
  }

  if (!tracks.length) {
    return { noTranscript: true, reason: "No caption tracks found for this video." };
  }

  const track = pickTrack(tracks, lang);
  const effectiveLang = track.snippet?.language ?? lang;
  const url = buildTimedtextUrl(videoId, effectiveLang);

  const response = await fetcher(url);
  if (response.status === 429) {
    // Distinct from noTranscript on purpose - a 429 means "ask again later,"
    // not "no captions exist." Confirmed live 2026-07-07: after repeated
    // calls in a short window, this unauthenticated endpoint starts
    // returning 429 for every video, indistinguishable from a genuine
    // empty result unless checked for explicitly. A caller (e.g. the
    // nightly batch) that treats rateLimited the same as noTranscript risks
    // concluding a whole caption-eligible batch has no captions when it's
    // actually just being throttled.
    return { rateLimited: true, reason: `timedtext endpoint returned HTTP 429 (rate limited)` };
  }
  if (!response.ok) {
    return { noTranscript: true, reason: `timedtext endpoint returned HTTP ${response.status}` };
  }
  const xml = await response.text();
  const transcript = parseTimedtextXml(xml);

  if (!transcript) {
    return { noTranscript: true, reason: "Caption track exists but returned empty content." };
  }

  return { transcript, lang: effectiveLang };
}
