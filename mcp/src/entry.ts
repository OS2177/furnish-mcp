// @guide:entry
// One serverless function answers every dynamic address of the MCP server:
//   /mcp                                     the MCP endpoint (Streamable HTTP, stateless)
//   /.well-known/oauth-protected-resource    who guards /mcp (RFC 9728)
//   /.well-known/oauth-authorization-server  how to get a token (RFC 8414)
//   /oauth/register|authorize|token|revoke   the OAuth server itself
//   /api/preview                             public, read-only tool runs for the guide's lab
import { createMcpHandler } from '@modelcontextprotocol/server'
import { z } from 'zod'
import * as O from './auth/oauth.ts'
import { buildServer, runTool } from './server.ts'
import { TOOLS } from './tools/index.ts'
import { catalog } from './catalog.ts'
import { setFx } from './shape.ts'
import type { Ctx, Scope } from './tools/types.ts'

let fxLoaded = false
const loadFx = async () => { if (fxLoaded) return; try { setFx(await catalog.fx()); fxLoaded = true } catch { /* fixed fallback rates in shape.ts */ } }

const toCtx = (c: O.AccessClaims | null): Ctx => c
  ? { account: { id: c.sub, name: c.nm, role: c.role, seller_id: c.sel }, scopes: c.scp as Scope[] }
  : { account: null, scopes: ['catalog:read'] }

const mcp = createMcpHandler((rc) => buildServer(toCtx((rc.authInfo?.extra?.claims as O.AccessClaims) ?? null)), { onerror: (e) => console.error('mcp', e.message) })

const CORS = { 'access-control-allow-origin': '*', 'access-control-allow-headers': 'authorization, content-type, mcp-protocol-version, mcp-session-id, last-event-id', 'access-control-allow-methods': 'GET, POST, DELETE, OPTIONS', 'access-control-expose-headers': 'www-authenticate, mcp-session-id, mcp-protocol-version' }

async function serveMcp(req: Request): Promise<Response> {
  const who = O.principal(req)
  if (!who) {
    const hadToken = /^Bearer\s+\S+/i.test(req.headers.get('authorization') ?? '')
    return new Response(JSON.stringify({ error: hadToken ? 'invalid_token' : 'unauthorized', error_description: 'Connect Furnish and sign in to get a token.' }), { status: 401, headers: { 'content-type': 'application/json', 'www-authenticate': O.challengeHeader(hadToken ? 'invalid_token' : undefined), ...CORS } })
  }
  await loadFx()
  const res = await mcp.fetch(req, { authInfo: { token: 'verified', clientId: who.cid, scopes: who.scp, expiresAt: who.exp, extra: { claims: who } } })
  const h = new Headers(res.headers); for (const [k, v] of Object.entries(CORS)) h.set(k, v)
  return new Response(res.body, { status: res.status, headers: h })
}

/** The guide's lab: run a read-only tool with no account and show exactly what the model would get. */
async function preview(req: Request): Promise<Response> {
  const q = new URL(req.url).searchParams
  const out = (b: unknown, s = 200) => new Response(JSON.stringify(b), { status: s, headers: { 'content-type': 'application/json', 'cache-control': 'no-store', ...CORS } })
  if (q.get('list')) return out({ tools: TOOLS.map((t) => ({ name: t.name, title: t.title, description: t.description, scope: t.scope, annotations: t.annotations, widget: !!t.widget, inputSchema: z.toJSONSchema(t.input, { io: 'input' }) })) })
  const t = TOOLS.find((x) => x.name === q.get('tool'))
  if (!t || t.scope !== 'catalog:read' || t.name === 'get_moodboard' && !q.get('args')?.includes('ids')) return out({ error: 'Only the catalogue tools run in the preview; project tools need sign-in.' }, 400)
  let args: unknown = {}
  try { args = JSON.parse(q.get('args') ?? '{}') } catch { return out({ error: 'args must be JSON' }, 400) }
  await loadFx()
  const started = Date.now()
  const r = await runTool(t, args, toCtx(null))
  const text = r.content[0]!.text
  let raw: unknown
  if (q.get('raw') && t.name === 'search_pieces') {
    // the same search, answered the way the backend answers: what a 1:1 endpoint wrapper would hand the model
    const a = args as Record<string, any>
    raw = await catalog.search({ category: a.category, material: a.materials, width_max: a.width?.max, price_max: a.price?.max, currency: a.currency ?? 'USD', limit: 20 })
  }
  return out({ tool: t.name, args, ms: Date.now() - started, model_sees: text, chars: text.length, tokens_approx: Math.round(text.length / 3.6), isError: !!(r as { isError?: boolean }).isError, widget_meta: (r as { _meta?: unknown })._meta ?? null, ...(raw ? { raw_backend: raw, raw_chars: JSON.stringify(raw).length, raw_tokens_approx: Math.round(JSON.stringify(raw).length / 3.6) } : {}) })
}

async function route(req: Request): Promise<Response> {
  const u = new URL(req.url)
  const r = u.searchParams.get('route') ?? u.pathname.replace(/^\/+/, '')
  if (req.method === 'OPTIONS') return new Response(null, { status: 204, headers: CORS })
  if (r === 'mcp') return serveMcp(req)
  if (r === 'prm') return O.jsonResponse(O.protectedResourceMetadata(), 200, { 'cache-control': 'public, max-age=300' })
  if (r === 'asm') return O.jsonResponse(O.authorizationServerMetadata(), 200, { 'cache-control': 'public, max-age=300' })
  if (r === 'register' && req.method === 'POST') return O.register(await req.json().catch(() => null))
  if (r === 'authorize' && req.method === 'GET') return O.authorizeGet(req)
  if (r === 'authorize' && req.method === 'POST') return O.authorizePost(req)
  if (r === 'token' && req.method === 'POST') return O.token(req)
  if (r === 'revoke' && req.method === 'POST') return O.jsonResponse({}) // stateless tokens: refresh rotation and one-hour access are the cut-off
  if (r === 'preview') return preview(req)
  return O.oauthError('not_found', `Nothing at ${u.pathname}`, 404)
}

async function handler(req: Request) {
  try { return await route(req) } catch (e) { console.error(e); return O.oauthError('server_error', 'Furnish had a problem. Try again.', 500) }
}
export const GET = handler, POST = handler, DELETE = handler, OPTIONS = handler
// @end
