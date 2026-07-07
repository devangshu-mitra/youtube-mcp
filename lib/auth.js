// OAuth2 token management for the YouTube Data API v3 - manual implementation
// (no google-auth-library dependency, same minimal-footprint philosophy as
// simplefin-mcp's raw-fetch approach). Standard installed-app authorization
// code flow: authorize.js gets the initial refresh token once, interactively;
// everything after that is a refresh-token exchange, no browser needed.

import { readFileSync, writeFileSync, chmodSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";

const __dirname = dirname(fileURLToPath(import.meta.url));
const CONFIG_PATH = join(__dirname, "..", "config.json");
const TOKEN_PATH = join(__dirname, "..", "token.json");

export const TOKEN_ENDPOINT = "https://oauth2.googleapis.com/token";
export const AUTH_ENDPOINT = "https://accounts.google.com/o/oauth2/v2/auth";
// captions.list (used by get_video_transcript) requires the wider force-ssl
// scope even for read-only access to videos the account doesn't own -
// youtube.readonly alone 403s on that one endpoint specifically (found live
// 2026-07-07). force-ssl is Google's own "Manage your YouTube account" scope,
// meaningfully broader than readonly - Devangshu explicitly approved this
// trade-off (2026-07-07) after being told exactly what it grants, before this
// change was made. Requesting both, space-separated, per Google's OAuth scope
// syntax - readonly is still the minimum needed for the other 3 tools.
export const READONLY_SCOPE =
	"https://www.googleapis.com/auth/youtube.readonly https://www.googleapis.com/auth/youtube.force-ssl";

export function loadConfig() {
  let raw;
  try {
    raw = readFileSync(CONFIG_PATH, "utf-8");
  } catch {
    throw new Error(
      `No config.json found at ${CONFIG_PATH}. Copy config.example.json to config.json and fill in your OAuth Client ID and Secret from Google Cloud Console.`
    );
  }
  // Self-healing permission fix: config.json holds a Client Secret and may
  // have been created with a default umask (readable by other local
  // accounts). Applied on every load, not just at creation time.
  try {
    chmodSync(CONFIG_PATH, 0o600);
  } catch {
    // Non-fatal - proceed even if this fails (e.g. read-only filesystem).
  }
  const config = JSON.parse(raw);
  if (!config.clientId || !config.clientSecret) {
    throw new Error("config.json is missing clientId or clientSecret.");
  }
  return config;
}

export function loadToken() {
  try {
    return JSON.parse(readFileSync(TOKEN_PATH, "utf-8"));
  } catch {
    return null;
  }
}

export function saveToken(token) {
  writeFileSync(TOKEN_PATH, JSON.stringify(token, null, 2), "utf-8");
  chmodSync(TOKEN_PATH, 0o600);
}

// 60s safety margin so a token doesn't expire mid-request.
export function isExpired(token) {
  return !token.expiresAt || Date.now() > token.expiresAt - 60_000;
}

async function refreshAccessToken(config, refreshToken) {
  const body = new URLSearchParams({
    client_id: config.clientId,
    client_secret: config.clientSecret,
    refresh_token: refreshToken,
    grant_type: "refresh_token",
  });
  const response = await fetch(TOKEN_ENDPOINT, {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body,
  });
  if (!response.ok) {
    throw new Error(`Token refresh failed: HTTP ${response.status} ${response.statusText}`);
  }
  const data = await response.json();
  return {
    accessToken: data.access_token,
    expiresAt: Date.now() + data.expires_in * 1000,
    refreshToken, // Google does not reissue the refresh token on a refresh-grant call.
  };
}

export async function getAccessToken() {
  const config = loadConfig();
  const token = loadToken();
  if (!token || !token.refreshToken) {
    throw new Error('No token.json found or it has no refreshToken. Run "npm run authorize" first.');
  }
  if (!isExpired(token)) return token.accessToken;

  const refreshed = await refreshAccessToken(config, token.refreshToken);
  saveToken(refreshed);
  return refreshed.accessToken;
}
