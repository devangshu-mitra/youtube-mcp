#!/usr/bin/env node
// Minimal, read-only MCP server for YouTube. Exposes Devangshu's own
// playlists and liked videos only - never posts, comments, likes, or
// modifies anything on the account (scope is youtube.readonly).

import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js";
import { z } from "zod";
import { youtubeGet } from "./lib/youtube.js";

const server = new McpServer({
  name: "youtube-mcp",
  version: "1.0.0",
});

server.tool(
  "list_playlists",
  "List the authenticated user's own YouTube playlists.",
  {
    maxResults: z.number().int().min(1).max(50).optional().describe("Results per page, default 25"),
    pageToken: z.string().optional().describe("Continuation token from a previous call's nextPageToken"),
  },
  async ({ maxResults, pageToken }) => {
    const data = await youtubeGet("/playlists", {
      part: "snippet,contentDetails",
      mine: true,
      maxResults: maxResults ?? 25,
      pageToken,
    });
    return { content: [{ type: "text", text: JSON.stringify(data, null, 2) }] };
  }
);

server.tool(
  "list_playlist_items",
  "List the videos in a specific playlist by its playlist ID.",
  {
    playlistId: z.string().describe("Playlist ID, from list_playlists"),
    maxResults: z.number().int().min(1).max(50).optional().describe("Results per page, default 25"),
    pageToken: z.string().optional().describe("Continuation token from a previous call's nextPageToken"),
  },
  async ({ playlistId, maxResults, pageToken }) => {
    const data = await youtubeGet("/playlistItems", {
      part: "snippet,contentDetails",
      playlistId,
      maxResults: maxResults ?? 25,
      pageToken,
    });
    return { content: [{ type: "text", text: JSON.stringify(data, null, 2) }] };
  }
);

server.tool(
  "list_liked_videos",
  "List the authenticated user's liked videos.",
  {
    maxResults: z.number().int().min(1).max(50).optional().describe("Results per page, default 25"),
    pageToken: z.string().optional().describe("Continuation token from a previous call's nextPageToken"),
  },
  async ({ maxResults, pageToken }) => {
    const data = await youtubeGet("/videos", {
      part: "snippet,contentDetails",
      myRating: "like",
      maxResults: maxResults ?? 25,
      pageToken,
    });
    return { content: [{ type: "text", text: JSON.stringify(data, null, 2) }] };
  }
);

const transport = new StdioServerTransport();
await server.connect(transport);
