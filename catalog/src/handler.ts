// The catalogue service's one HTTP entry. A plain REST API, deliberately shaped like an ordinary backend:
// public reads for listings and images, and account-scoped project endpoints behind a service key.
// The MCP server is its only caller for anything private.
import { timingSafeEqual } from 'node:crypto'
import { search, piece, seller, sellers, fx, withSeller, CATEGORIES, pieces, type Query } from '../lib/catalog.ts'
import { svg } from '../lib/images.ts'
import * as db from '../lib/db.ts'
import { applyOps, ChangeError, type Op } from '../lib/changes.ts'
import { HOME_HTML } from './home.ts'

const json = (body: unknown, status = 200, headers: Record<string, string> = {}) =>
  new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json', 'access-control-allow-origin': '*', ...headers } })
const fail = (status: number, code: string, message: string, detail?: unknown) => json({ error: { code, message, ...(detail !== undefined ? { detail } : {}) } }, status)

const strip = (p: object) => ({ ...p })
const list = (v: string | null) => (v ? v.split(',').map((s) => s.trim()).filter(Boolean) : undefined)
const num = (v: string | null) => (v == null || v === '' ? undefined : Number.isFinite(Number(v)) ? Number(v) : NaN)

function parseQuery(sp: URLSearchParams): Query | string {
  const q: Query = {
    q: sp.get('q') ?? undefined, category: list(sp.get('category')), material: list(sp.get('material')), material_family: list(sp.get('material_family')),
    construction: list(sp.get('construction')), period: list(sp.get('period')), style: list(sp.get('style')), designer: sp.get('designer') ?? undefined,
    seller: list(sp.get('seller')), country: list(sp.get('country'))?.map((c) => c.toUpperCase()), city: list(sp.get('city')), ships_to: sp.get('ships_to') ?? undefined,
    availability: list(sp.get('availability')) as Query['availability'], condition: list(sp.get('condition')), ids: list(sp.get('ids')),
    currency: (sp.get('currency') ?? 'USD').toUpperCase(), sort: (sp.get('sort') ?? undefined) as Query['sort'],
  }
  for (const k of ['width_min', 'width_max', 'depth_min', 'depth_max', 'height_min', 'height_max', 'price_min', 'price_max', 'limit', 'offset'] as const) {
    const n = num(sp.get(k)); if (Number.isNaN(n)) return `${k} must be a number`; if (n !== undefined) q[k] = n
  }
  if (!fx[q.currency!]) return `currency must be one of ${Object.keys(fx).join(', ')}`
  return q
}

function serviceOk(req: Request) {
  const want = process.env.CATALOG_SERVICE_KEY ?? ''
  const got = req.headers.get('x-service-key') ?? ''
  return want.length > 0 && got.length === want.length && timingSafeEqual(Buffer.from(got), Buffer.from(want))
}

async function route(req: Request): Promise<Response> {
  const u = new URL(req.url)
  const path = (u.pathname.startsWith('/api/') ? '/v1/' + (u.searchParams.get('path') ?? '') : u.pathname).replace(/\/+$/, '')
  const parts = path.split('/').filter(Boolean) // ['v1', ...]
  const [, a, b, c] = parts
  const m = req.method

  if (m === 'OPTIONS') return new Response(null, { status: 204, headers: { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*', 'access-control-allow-methods': 'GET,POST,PATCH,DELETE' } })

  // people opening the catalogue in a browser get a page to browse; machines get JSON
  if (u.searchParams.get('home') && m === 'GET' && (req.headers.get('accept') ?? '').includes('text/html')) return new Response(HOME_HTML, { headers: { 'content-type': 'text/html; charset=utf-8', 'cache-control': 'public, max-age=300' } })

  // ── public reads ──────────────────────────────────────────────────────────
  if (!a && m === 'GET') return json({ service: 'furnish-catalog', pieces: pieces.length, sellers: sellers.length, endpoints: ['GET /v1/pieces', 'GET /v1/pieces/:id', 'GET /v1/categories', 'GET /v1/sellers', 'GET /v1/sellers/:id', 'GET /v1/fx', 'GET /v1/images/:id/:view.svg', 'POST /v1/accounts*', 'GET /v1/accounts/:id*', 'GET|POST /v1/projects*', 'GET|PATCH|DELETE /v1/projects/:id*', 'POST /v1/projects/:id/changes*'], note: '* needs x-service-key; project routes also need x-account-id' })
  if (a === 'pieces' && !b && m === 'GET') { const q = parseQuery(u.searchParams); return typeof q === 'string' ? fail(400, 'bad_query', q) : json(search(q), 200, { 'cache-control': 'public, max-age=60' }) }
  if (a === 'pieces' && b && m === 'GET') { const p = piece(b); return p ? json(withSeller(p), 200, { 'cache-control': 'public, max-age=300' }) : fail(404, 'not_found', `No piece ${b}`) }
  if (a === 'categories' && m === 'GET') return json(CATEGORIES.map((c) => ({ id: c, synonyms: pieces.find((p) => p.category === c)!.category_synonyms, count: pieces.filter((p) => p.category === c).length })))
  if (a === 'sellers' && m === 'GET') { if (b) { const s = seller(b); return s ? json(s) : fail(404, 'not_found', `No seller ${b}`) } return json(sellers) }
  if (a === 'fx' && m === 'GET') return json({ base: 'USD', note: 'fixed demo rates: 1 unit of the currency in USD', rates: fx })
  if (a === 'images' && b && c && m === 'GET') {
    const p = piece(b); const body = p ? svg(p, c.replace(/\.svg$/, '')) : null
    return body ? new Response(body, { headers: { 'content-type': 'image/svg+xml', 'cache-control': 'public, max-age=86400, immutable', 'access-control-allow-origin': '*' } }) : fail(404, 'not_found', 'No such image')
  }

  // ── private: only the MCP server, holding the service key ───────────────────
  if (!serviceOk(req)) return fail(401, 'unauthorized', 'This endpoint needs the service key.')
  const body = m === 'POST' || m === 'PATCH' ? await req.json().catch(() => null) : null

  if (a === 'accounts' && !b && m === 'POST') {
    const name = String(body?.name ?? '').trim().slice(0, 60)
    const role = ['designer', 'homeowner', 'seller'].includes(body?.role) ? body.role : 'designer'
    const sid = role === 'seller' ? String(body?.seller_id ?? '') : null
    if (!name) return fail(400, 'bad_request', 'name is required')
    if (role === 'seller' && !seller(sid!)) return fail(400, 'bad_request', 'seller_id must name a seller in the catalogue')
    return json(await db.createAccount({ name, role, seller_id: sid }), 201)
  }
  if (a === 'accounts' && b && m === 'GET') { const acc = await db.getAccount(b); return acc ? json(acc) : fail(404, 'not_found', 'No such account') }
  if (a === 'oauth' && b === 'consume' && m === 'POST') return json({ fresh: await db.consumeOnce(String(body?.jti ?? '')) })

  if (a === 'projects') {
    const acc = req.headers.get('x-account-id') ?? ''
    if (!acc) return fail(400, 'bad_request', 'x-account-id is required')
    if (!b && m === 'GET') return json((await db.listProjects(acc)).map(strip))
    if (!b && m === 'POST') {
      const name = String(body?.name ?? '').trim().slice(0, 120)
      if (!name) return fail(400, 'bad_request', 'name is required')
      const cur = String(body?.currency ?? 'USD').toUpperCase()
      if (!fx[cur]) return fail(400, 'bad_request', `currency must be one of ${Object.keys(fx).join(', ')}`)
      return json(strip(await db.createProject(acc, { name, client: body?.client ?? null, budget: body?.budget ?? null, currency: cur, brief: body?.brief ?? {} })), 201)
    }
    const p = await db.getProject(acc, b!)
    if (!p) return fail(404, 'not_found', `No project ${b} in this account`)
    if (!c && m === 'GET') return json(strip(p))
    if (!c && m === 'DELETE') { await db.deleteProject(acc, p.id); return json({ deleted: p.id }) }
    if (!c && m === 'PATCH') {
      const patch: Record<string, unknown> = {}
      for (const k of ['name', 'client', 'budget', 'currency', 'brief'] as const) if (body && k in body) patch[k] = body[k]
      if (patch.currency && !fx[String(patch.currency)]) return fail(400, 'bad_request', 'unknown currency')
      const saved = await db.saveProject(acc, p, patch)
      return saved ? json(strip(saved)) : fail(409, 'conflict', 'The project changed while saving. Read it again and retry.')
    }
    if (c === 'changes' && m === 'POST') {
      const ops = Array.isArray(body?.ops) ? (body.ops as Op[]) : null
      if (!ops?.length) return fail(400, 'bad_request', 'ops must be a non-empty array')
      // retry once on a concurrent write; the ops are re-applied to the fresh copy
      for (let attempt = 0, cur = p; attempt < 2; attempt++) {
        let items
        try { items = applyOps(cur.items, ops) } catch (e) { if (e instanceof ChangeError) return fail(422, e.code, e.message, e.detail); throw e }
        const saved = await db.saveProject(acc, cur, { items })
        if (saved) return json(strip(saved))
        const fresh = await db.getProject(acc, p.id); if (!fresh) break; cur = fresh
      }
      return fail(409, 'conflict', 'The project kept changing while saving. Try again.')
    }
  }
  return fail(404, 'not_found', `No route ${m} ${path}`)
}

async function handler(req: Request) {
  try { return await route(req) } catch (e) { console.error(e); return fail(500, 'internal', 'The catalogue had a problem. Try again.') }
}
export const GET = handler, POST = handler, PATCH = handler, DELETE = handler, OPTIONS = handler
