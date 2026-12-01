# Furnish

Remote MCP server for furnishing a room, the mock catalogue it runs on, and a mentor-mode guide to how it is built. Read README.md.

- Two Vercel projects, deployed from this machine (not by GitHub pushes): `catalog/` → furnish-catalog, `mcp/` → iaos21-furnish.
- Deploy with `npm run deploy` in each folder; both bundle locally with esbuild first, and Vercel builds nothing.
- After deploying mcp: `MCP_URL=https://iaos21-furnish.vercel.app node --test test/e2e.test.ts`, then `node scripts/trace.mjs` and deploy again if the trace changed.
- Comments marked `@guide` appear in the guide's code browser; keep them plain, teaching and true.
- Storage is the private Vercel Blob store `furnish-demo`, owned by the catalogue service only.
