// The header every request from the app carries, naming the client. The MCP
// server sends the same header with "mcp". The server's error relay takes the
// app's reports by it (soloclef_api/internal/errorrelay); every other route
// accepts a request with or without it.
export const CLIENT_HEADER = { "X-Soloclef-Client": "app" } as const;
