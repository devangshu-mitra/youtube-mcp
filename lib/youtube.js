// Thin wrapper over the YouTube Data API v3 REST surface. Read-only by
// construction - every call here is a GET; nothing in this file can post,
// comment, like, or modify anything on the account.

import { getAccessToken } from "./auth.js";

const API_BASE = "https://www.googleapis.com/youtube/v3";

export function buildQuery(params = {}) {
  const query = new URLSearchParams();
  for (const [key, value] of Object.entries(params)) {
    if (value === undefined || value === null) continue;
    query.set(key, String(value));
  }
  return query;
}

export async function youtubeGet(path, params = {}) {
  const accessToken = await getAccessToken();
  const url = new URL(API_BASE + path);
  url.search = buildQuery(params).toString();

  const response = await fetch(url, {
    headers: { Authorization: `Bearer ${accessToken}` },
  });
  if (!response.ok) {
    const body = await response.text();
    throw new Error(`YouTube API request failed: HTTP ${response.status} ${response.statusText} - ${body}`);
  }
  return response.json();
}
