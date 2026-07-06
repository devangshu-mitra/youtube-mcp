#!/usr/bin/env node
// One-time setup: runs the OAuth2 consent flow and stores a refresh token in
// token.json. Run this yourself with your own Google Cloud OAuth credentials
// (config.json) - it opens your browser and waits for you to approve access;
// it is never run on your behalf by an agent.
//
// Usage: npm run authorize

import { createServer } from "node:http";
import { exec } from "node:child_process";
import { randomBytes } from "node:crypto";
import { loadConfig, saveToken, AUTH_ENDPOINT, TOKEN_ENDPOINT, READONLY_SCOPE } from "./lib/auth.js";

async function exchangeCodeForTokens(config, code) {
  const body = new URLSearchParams({
    client_id: config.clientId,
    client_secret: config.clientSecret,
    code,
    grant_type: "authorization_code",
    redirect_uri: config.redirectUri,
  });
  const response = await fetch(TOKEN_ENDPOINT, {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body,
  });
  if (!response.ok) {
    const text = await response.text();
    throw new Error(`Token exchange failed: HTTP ${response.status} - ${text}`);
  }
  return response.json();
}

async function main() {
  const config = loadConfig();
  const redirectUrl = new URL(config.redirectUri);
  // CSRF/injection guard (RFC 6749 10.12): a random, per-run value that must
  // round-trip through Google unmodified. Without this, any request that
  // reaches this callback with a `code` param - not just Google's real
  // redirect - would get silently exchanged for tokens.
  const expectedState = randomBytes(16).toString("hex");

  const authUrl = new URL(AUTH_ENDPOINT);
  authUrl.searchParams.set("client_id", config.clientId);
  authUrl.searchParams.set("redirect_uri", config.redirectUri);
  authUrl.searchParams.set("response_type", "code");
  authUrl.searchParams.set("scope", READONLY_SCOPE);
  authUrl.searchParams.set("access_type", "offline");
  authUrl.searchParams.set("prompt", "consent");
  authUrl.searchParams.set("state", expectedState);

  const server = createServer(async (req, res) => {
    const url = new URL(req.url, config.redirectUri);
    if (url.pathname !== redirectUrl.pathname) {
      res.writeHead(404).end();
      return;
    }
    if (url.searchParams.get("state") !== expectedState) {
      res.writeHead(400, { "Content-Type": "text/plain" }).end("State mismatch - ignoring this request.");
      return;
    }
    const code = url.searchParams.get("code");
    const error = url.searchParams.get("error");

    if (error) {
      res.writeHead(400, { "Content-Type": "text/plain" }).end(`Authorization denied: ${error}`);
      console.error(`Authorization denied: ${error}`);
      server.close();
      process.exit(1);
    }

    try {
      const tokens = await exchangeCodeForTokens(config, code);
      saveToken({
        accessToken: tokens.access_token,
        refreshToken: tokens.refresh_token,
        expiresAt: Date.now() + tokens.expires_in * 1000,
      });
      res.writeHead(200, { "Content-Type": "text/plain" }).end("Authorized. You can close this tab and return to the terminal.");
      console.log("Saved token.json. YouTube MCP server is ready to use.");
    } catch (err) {
      res.writeHead(500, { "Content-Type": "text/plain" }).end("Token exchange failed - see the terminal for details.");
      console.error(err.message);
    } finally {
      server.close();
      process.exit(error || !code ? 1 : 0);
    }
  });

  server.listen(Number(redirectUrl.port), "127.0.0.1", () => {
    console.log(`Listening on ${config.redirectUri} for the OAuth callback.`);
    console.log(`Opening: ${authUrl.toString()}`);
    console.log("If your browser does not open automatically, paste that URL in yourself.");
    exec(`open "${authUrl.toString()}"`);
  });
}

main().catch((err) => {
  console.error(err.message);
  process.exit(1);
});
