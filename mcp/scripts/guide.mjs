// Collects the real source files for the guide's code browser, with each file's @guide note as its summary.
// Run as part of npm run build, so the guide always shows the code that is deployed.
import { readFileSync, writeFileSync, existsSync } from 'node:fs'
const root = new URL('../../', import.meta.url)
const FILES = [
  ['mcp', 'src/entry.ts', 'One function for every address: /mcp, discovery, sign-in, preview.'],
  ['mcp', 'src/server.ts', 'Builds the MCP server per request: tools, widget, vocabulary, prompt.'],
  ['mcp', 'src/tools/types.ts', 'What a tool is: name, words for the model, schema, scope, run.'],
  ['mcp', 'src/tools/search.ts', 'search_pieces: interpret, enforce, shape, recover with near misses.'],
  ['mcp', 'src/tools/shortlist.ts', 'shortlist_for_room: a brief becomes a costed shortlist per slot.'],
  ['mcp', 'src/tools/pieces.ts', 'get_pieces and compare_pieces.'],
  ['mcp', 'src/tools/projects.ts', 'Projects: list, open, update (all or nothing), cost, mood board.'],
  ['mcp', 'src/vocab.ts', 'Designer words to exact filters: credenza, inches, solid walnut, mid-century.'],
  ['mcp', 'src/shape.ts', 'Full records to compact rows sized for a context window.'],
  ['mcp', 'src/auth/oauth.ts', 'The OAuth 2.1 server: metadata, registration, authorize, token.'],
  ['mcp', 'src/auth/tokens.ts', 'Signed, self-contained tokens.'],
  ['mcp', 'src/auth/pages.ts', 'The sign-in and consent page.'],
  ['mcp', 'src/catalog.ts', 'The only door to data: HTTP calls to the catalogue service.'],
  ['mcp', 'src/widget/widget.html', 'The in-chat view: cards and a project board.'],
  ['mcp', 'test/e2e.test.ts', 'End to end: connect like Claude does, then use every tool.'],
  ['catalog', 'src/home.ts', 'The catalogue’s page for people, at its root address.'],
  ['catalog', 'src/handler.ts', 'The mock backend: a plain REST API, on its own deployment.'],
  ['catalog', 'lib/catalog.ts', 'Filtering, sorting, paging and facets over the listings.'],
  ['catalog', 'lib/changes.ts', 'Applies a batch of project changes, all or nothing.'],
  ['catalog', 'lib/db.ts', 'Storage with conditional writes (optimistic concurrency).'],
  ['catalog', 'lib/images.ts', 'Drawn, true-to-scale product images in three views.'],
  ['catalog', 'scripts/generate.mjs', 'Generates the fictional catalogue, the same every time.'],
]
const out = FILES.filter(([svc, f]) => existsSync(new URL(`${svc}/${f}`, root))).map(([svc, f, about]) => {
  const code = readFileSync(new URL(`${svc}/${f}`, root), 'utf8').replace(/\/\/ generated[^\n]*\n/, '')
  return { service: svc === 'mcp' ? 'MCP server' : 'Catalogue service', path: `${svc}/${f}`, about, lines: code.split('\n').length, code }
})
writeFileSync(new URL('../public/source.json', import.meta.url), JSON.stringify(out))
console.log(`guide: ${out.length} files, ${out.reduce((n, f) => n + f.lines, 0)} lines`)
