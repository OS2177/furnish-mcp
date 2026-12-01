// Settings the server reads from its environment. Nothing secret is ever logged or returned.
export const env = {
  /** Public address of this MCP server, e.g. https://furnish-mcp.vercel.app */
  get base() { return (process.env.PUBLIC_URL ?? 'http://localhost:4200').replace(/\/$/, '') },
  /** Where the catalogue service lives (its own deployment). */
  get catalog() { return (process.env.CATALOG_URL ?? 'http://localhost:4100').replace(/\/$/, '') },
  get catalogKey() { return process.env.CATALOG_SERVICE_KEY ?? '' },
  /** Signs every token this server issues. Rotating it signs everyone out. */
  get tokenSecret() { return process.env.TOKEN_SECRET ?? 'dev-only-secret-change-me' },
}
export const resourceUrl = () => `${env.base}/mcp`
