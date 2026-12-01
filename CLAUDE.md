# Furnish

Practice build for an MCP engineer application (furniture search, scour.design's brief): remote MCP server + mock catalogue + mentor-mode guide. Read README.md.

- Two Vercel projects, not on GitHub deploys: `catalog/` → furnish-catalog, `mcp/` → iaos21-furnish (public address iaos21-furnish.vercel.app). The old project `furnish-mcp` is unused; furnish-mcp.vercel.app belongs to someone else.
- Deploy with `npm run deploy` in each folder (bundles locally first). Vercel builds nothing for mcp (buildCommand is an echo).
- After deploying mcp: `MCP_URL=https://iaos21-furnish.vercel.app node --test test/e2e.test.ts`, then `node scripts/trace.mjs` and deploy again if the trace changed.
- Comments marked `@guide` are shown in the guide's code browser; keep them teaching, plain and true.
- Storage is a private Vercel Blob store, never REMIX's Supabase key.
