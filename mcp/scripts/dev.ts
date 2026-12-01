// Local server: node scripts/dev.ts (port 4200). Applies the same rewrites as vercel.json, then calls the
// same handler Vercel runs, and serves public/ for everything else.
import { createServer } from 'node:http'
import { readFile } from 'node:fs/promises'
import { GET } from '../src/entry.ts'
const port = Number(process.env.PORT ?? 4200)
const ROUTES: [RegExp, string][] = [
  [/^\/mcp$/, 'mcp'], [/^\/\.well-known\/oauth-protected-resource(\/mcp)?$/, 'prm'], [/^\/\.well-known\/oauth-authorization-server(\/mcp)?$/, 'asm'],
  [/^\/oauth\/(register|authorize|token|revoke)$/, '$1'], [/^\/api\/preview$/, 'preview'],
]
createServer(async (req, res) => {
  const u = new URL(req.url!, `http://localhost:${port}`)
  const hit = ROUTES.find(([re]) => re.test(u.pathname))
  if (!hit) {
    const file = u.pathname === '/' ? '/index.html' : u.pathname
    try { const b = await readFile(new URL(`../public${file}`, import.meta.url)); res.writeHead(200, { 'content-type': file.endsWith('.html') ? 'text/html' : file.endsWith('.js') ? 'text/javascript' : file.endsWith('.json') ? 'application/json' : 'application/octet-stream' }); res.end(b) } catch { res.writeHead(404); res.end('not found') }
    return
  }
  u.searchParams.set('route', u.pathname.replace(hit[0], hit[1]).replace(/^\//, '').replace(/^.*\/(register|authorize|token|revoke)$/, '$1'))
  if (hit[1] !== '$1') u.searchParams.set('route', hit[1])
  const chunks: Buffer[] = []; for await (const c of req) chunks.push(c as Buffer)
  const r = await GET(new Request(u, { method: req.method, headers: req.headers as HeadersInit, body: chunks.length ? Buffer.concat(chunks) : undefined, redirect: 'manual' } as RequestInit))
  const h: Record<string, string> = {}; r.headers.forEach((v, k) => { h[k] = v })
  res.writeHead(r.status, h)
  if (r.body) { const reader = r.body.getReader(); for (;;) { const { done, value } = await reader.read(); if (done) break; res.write(value) } }
  res.end()
}).listen(port, () => console.log(`furnish mcp on http://localhost:${port}/mcp`))
