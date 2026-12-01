# Furnish

A remote MCP server that lets an AI assistant help someone furnish a room from start to finish, plus the mock catalogue it runs on, plus a guide to how it is built.

- **MCP server:** https://iaos21-furnish.vercel.app/mcp (OAuth sign-in, demo accounts)
- **Guide (mentor mode):** https://iaos21-furnish.vercel.app/
- **Catalogue:** https://furnish-catalog.vercel.app (browse) and /v1 (API)

Every gallery, maker and piece is fictional and generated. Prices, exchange rates and shipping are demo estimates.

## What it does

| Tool | The job |
| --- | --- |
| `shortlist_for_room` | Turn a brief (room, style, size, budget, or a photo described by the assistant) into options per slot and one suggested set within budget |
| `search_pieces` | Find pieces by exact width, depth, height, material, maker, period, location and stock; near misses when little fits; a seller's own stock |
| `get_pieces` | Full specs and high-resolution images for mood boards and room visuals |
| `compare_pieces` | Side by side in one currency and unit, with the differences stated and a fit check against a wall |
| `list_projects`, `get_project` | Projects as bundles or wishlists, with warnings when a saved piece sells or changes price |
| `update_project` | Save, remove, swap and move pieces; every change in one call applies together or not at all |
| `project_cost` | Cost of a room or a project: subtotals, shipping estimate, budget left, lead time, blockers |
| `get_moodboard` | Images, palette and a paragraph for an image generator |

Search results and projects also render as an in-chat widget (MCP Apps for Claude and others, ChatGPT Apps for ChatGPT).

## Layout

```
catalog/   the mock backend: REST API, generated catalogue, drawn images, accounts and projects (Vercel project furnish-catalog)
mcp/       the MCP server: tools, OAuth 2.1, widget, guide (Vercel project iaos21-furnish)
```

The MCP server reaches data only through `mcp/src/catalog.ts`. Connecting a real platform means rewriting that file.

## Run it locally

```bash
cd catalog && npm i && BLOB_READ_WRITE_TOKEN=... CATALOG_SERVICE_KEY=dev node scripts/dev.ts      # :4100
cd mcp && npm i && npm run build && CATALOG_URL=http://localhost:4100 CATALOG_SERVICE_KEY=dev PUBLIC_URL=http://localhost:4200 node scripts/dev.ts   # :4200
cd mcp && node --test test/e2e.test.ts                     # or MCP_URL=https://iaos21-furnish.vercel.app
```

## Deploy

```bash
cd catalog && npm run deploy     # bundles src/handler.ts to api/v1.mjs, then vercel deploy --prod
cd mcp && npm run deploy         # widget, guide data, bundle, then vercel deploy --prod
```

Both bundle locally with esbuild; Vercel runs the bundles as they are. After a deploy, run the end-to-end test against production and `node scripts/trace.mjs` to refresh the guide's trace.

## Settings

| Project | Variable | What |
| --- | --- | --- |
| catalog | `BLOB_READ_WRITE_TOKEN` | private Blob store `furnish-demo` (accounts, projects, used codes) |
| catalog, mcp | `CATALOG_SERVICE_KEY` | shared secret for the private catalogue routes |
| catalog | `PUBLIC_URL` | for image links |
| mcp | `CATALOG_URL`, `PUBLIC_URL`, `TOKEN_SECRET` | where the catalogue is, this server's address, the token signing key |
