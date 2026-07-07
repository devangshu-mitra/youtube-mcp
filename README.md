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

`npm test` verifies the pure logic (token-expiry checking, query building, transcript parsing). The actual MCP server (`npm start`) needs `config.json` and `token.json` in place first - `node index.js` is what gets registered with Claude Code:

```bash
claude mcp add -s user youtube -- node /Users/devangshu-mitra/Devangshu/youtube-mcp/index.js
```

Then in a fresh session, ask for your playlists or liked videos to verify `list_playlists` / `list_playlist_items` / `list_liked_videos` work, or ask for a video transcript to verify `get_video_transcript`.

## Tools

### `list_playlists`
List the authenticated user's own YouTube playlists.

| Param | Type | Description |
|---|---|---|
| `maxResults` | number (1-50) | Results per page, default 25 |
| `pageToken` | string | Continuation token from a previous call's `nextPageToken` |

### `list_playlist_items`
List the videos in a specific playlist by its playlist ID.

| Param | Type | Description |
|---|---|---|
| `playlistId` | string | Playlist ID, from `list_playlists` |
| `maxResults` | number (1-50) | Results per page, default 25 |
| `pageToken` | string | Continuation token from a previous call's `nextPageToken` |

### `list_liked_videos`
List the authenticated user's liked videos.

| Param | Type | Description |
|---|---|---|
| `maxResults` | number (1-50) | Results per page, default 25 |
| `pageToken` | string | Continuation token from a previous call's `nextPageToken` |

### `get_video_transcript`
Get the transcript (caption text) for a YouTube video by its video ID.

| Param | Type | Description |
|---|---|---|
| `videoId` | string | YouTube video ID (e.g. `dQw4w9WgXcQ`) |
| `lang` | string | BCP-47 language code, default `"en"`. Falls back to first available track if requested language not found. |

Returns `{ "transcript": "...", "lang": "en" }` when captions are available, or
`{ "noTranscript": true, "reason": "..." }` when they are not. Never errors on
uncaptioned videos - roughly 90% of saved/liked videos have no captions, so a
clean no-transcript result is the common case, not an exception.

**Important - this tool uses two different mechanisms (intentional):**

The other three tools (`list_playlists`, `list_playlist_items`, `list_liked_videos`) exclusively use the **official YouTube Data API v3** (`https://www.googleapis.com/youtube/v3/...`), authenticated via OAuth2.

`get_video_transcript` uses **both**:

1. **`captions.list` (official Data API v3, OAuth-authenticated)** — to check whether caption tracks exist and enumerate available languages. This works fine for videos you don't own; read-only metadata access is within the `youtube.readonly` scope.

2. **`https://www.youtube.com/api/timedtext` (YouTube's public caption endpoint, no OAuth)** — to fetch the actual caption text. This is a separate, unauthenticated public endpoint that is NOT part of the Data API v3 surface. The official `captions.download` endpoint (which would be the "correct-looking" Data API approach) only works for videos the authenticated user **owns/uploaded** — it returns HTTP 403 for all other videos. Since every video this tool is called against is a saved or liked video from other creators, `captions.download` cannot be used here. The `timedtext` endpoint is what YouTube's own video player uses client-side to serve captions, and is the mechanism used by every popular open-source YouTube transcript library.

This distinction matters for anyone auditing this code: the split is not a shortcut or oversight — it reflects the actual API surface YouTube exposes for reading captions on videos you don't own.

**Do not invoke `get_video_transcript` against music videos** — reproducing song lyrics is prohibited. This is a usage-time decision for the caller; the tool itself has no special-casing for it (see the comment in `index.js`).

## Files

- `authorize.js` - one-time OAuth flow, run by you directly, never by an agent.
- `index.js` - the MCP server (4 read-only tools).
- `lib/auth.js` - token storage and refresh.
- `lib/youtube.js` - thin wrapper over the YouTube Data API v3.
- `lib/transcript.js` - caption track lookup (via Data API v3) and timedtext fetching/parsing.
- `config.json`, `token.json` - gitignored, never committed.
