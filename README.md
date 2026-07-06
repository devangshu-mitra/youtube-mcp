# youtube-mcp

Minimal, read-only MCP server exposing your own YouTube playlists and liked videos. Never posts, comments, likes, or modifies anything - the OAuth scope is `youtube.readonly`.

## One-time setup (you do this - not automatable)

1. Go to [console.cloud.google.com](https://console.cloud.google.com), create or select a project.
2. Enable "YouTube Data API v3" for that project (APIs & Services > Library > search "YouTube Data API v3" > Enable).
3. Configure the OAuth consent screen (APIs & Services > OAuth consent screen): app name, your email, add the scope `.../auth/youtube.readonly`. If it asks for a user type, "External" is fine for personal use - you'll just add yourself as a test user.
4. Create an OAuth Client ID (APIs & Services > Credentials > Create Credentials > OAuth client ID). Application type: **Desktop app**.
5. Copy the Client ID and Client Secret it gives you.
6. In this directory: `cp config.example.json config.json`, then paste your Client ID and Client Secret into `config.json`. Never paste these into a chat session. Note: for a Desktop-app-type OAuth client, Google's registered redirect URI is just `http://localhost` with no port - the loopback flow accepts any port at runtime, so `config.json`'s `redirectUri` (`http://localhost:8765` by default) does not need to match a specific port registered in Cloud Console.
7. `npm install`
8. `npm run authorize` - this opens your browser to Google's consent screen. Approve read-only access to your YouTube account. It saves a `token.json` here and the terminal will confirm success.

## Use

`npm test` verifies the pure logic (token-expiry checking, query building). The actual MCP server (`npm start`) needs `config.json` and `token.json` in place first - `node index.js` is what gets registered with Claude Code:

```bash
claude mcp add -s user youtube -- node /Users/devangshu-mitra/Devangshu/youtube-mcp/index.js
```

Then in a fresh session, ask for your playlists or liked videos to verify `list_playlists` / `list_playlist_items` / `list_liked_videos` work.

## Files

- `authorize.js` - one-time OAuth flow, run by you directly, never by an agent.
- `index.js` - the MCP server (3 read-only tools).
- `lib/auth.js` - token storage and refresh.
- `lib/youtube.js` - thin wrapper over the YouTube Data API v3.
- `config.json`, `token.json` - gitignored, never committed.
