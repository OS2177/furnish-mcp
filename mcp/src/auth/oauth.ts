// @guide:oauth
// The OAuth 2.1 authorization server for the MCP endpoint. Claude and ChatGPT find it on their own:
// 1. They call /mcp without a token and get 401 with a link to the protected-resource metadata.
// 2. That names this server; its metadata lists the endpoints below.
// 3. They register themselves (RFC 7591), or present a client-metadata URL as their id.
// 4. They send the user to /oauth/authorize with a PKCE challenge. The user signs in and allows.
// 5. They trade the one-time code plus the PKCE verifier for an access token bound to /mcp.
// Codes are single use, refresh tokens rotate, access tokens last an hour.
import { createHash } from 'node:crypto'
import { env, resourceUrl } from '../env.ts'
import { sign, verify, type Claims } from './tokens.ts'
import { catalog } from '../catalog.ts'
import { signInPage, donePage } from './pages.ts'

export const SCOPES = ['catalog:read', 'projects:read', 'projects:write'] as const
export type AccessClaims = Claims & { sub: string; nm: string; role: 'designer' | 'homeowner' | 'seller'; sel: string | null; scp: string[]; aud: string; cid: string }
const ACCESS_TTL = 3600, REFRESH_TTL = 30 * 86400, CODE_TTL = 300

const json = (body: unknown, status = 200, extra: Record<string, string> = {}) => new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json', 'cache-control': 'no-store', 'access-control-allow-origin': '*', ...extra } })
const oauthError = (error: string, description: string, status = 400) => json({ error, error_description: description }, status)

export const protectedResourceMetadata = () => ({
  resource: resourceUrl(), authorization_servers: [env.base], scopes_supported: [...SCOPES], bearer_methods_supported: ['header'],
  resource_name: 'Furnish', resource_documentation: `${env.base}/`,
})
export const authorizationServerMetadata = () => ({
  issuer: env.base,
  authorization_endpoint: `${env.base}/oauth/authorize`, token_endpoint: `${env.base}/oauth/token`,
  registration_endpoint: `${env.base}/oauth/register`, revocation_endpoint: `${env.base}/oauth/revoke`,
  response_types_supported: ['code'], grant_types_supported: ['authorization_code', 'refresh_token'],
  code_challenge_methods_supported: ['S256'], token_endpoint_auth_methods_supported: ['none'],
  scopes_supported: [...SCOPES], client_id_metadata_document_supported: true, service_documentation: `${env.base}/`,
})
export const challengeHeader = (error?: string) => `Bearer resource_metadata="${env.base}/.well-known/oauth-protected-resource/mcp", scope="${SCOPES.join(' ')}"${error ? `, error="${error}"` : ''}`

// ── clients ────────────────────────────────────────────────────────────────
interface Client { id: string; name: string; redirects: string[] }
const okRedirect = (u: string) => { try { const x = new URL(u); return x.protocol === 'https:' || ((x.protocol === 'http:') && ['localhost', '127.0.0.1', '[::1]'].includes(x.hostname)) } catch { return false } }

/** Stateless registration: the client id is a signed note of the client's name and redirect URIs. */
export function register(body: any): Response {
  const uris: string[] = Array.isArray(body?.redirect_uris) ? body.redirect_uris.map(String) : []
  if (!uris.length || !uris.every(okRedirect)) return oauthError('invalid_redirect_uri', 'redirect_uris must be https URLs, or http on localhost.')
  const name = String(body?.client_name ?? 'An AI assistant').slice(0, 80)
  const id = sign('client', { n: name, r: uris }, 10 * 365 * 86400)
  return json({ client_id: id, client_name: name, redirect_uris: uris, token_endpoint_auth_method: 'none', grant_types: ['authorization_code', 'refresh_token'], response_types: ['code'], client_id_issued_at: Math.floor(Date.now() / 1000) }, 201)
}

/** A client is either one we registered (signed id) or one that hosts its own metadata at an https URL. */
async function resolveClient(id: string): Promise<Client | null> {
  if (id.startsWith('https://')) {
    try {
      const res = await fetch(id, { headers: { accept: 'application/json' }, signal: AbortSignal.timeout(5000), redirect: 'error' })
      const text = await res.text(); if (!res.ok || text.length > 20000) return null
      const doc = JSON.parse(text)
      if (doc.client_id !== id || !Array.isArray(doc.redirect_uris)) return null
      return { id, name: String(doc.client_name ?? new URL(id).hostname).slice(0, 80), redirects: doc.redirect_uris.map(String).filter(okRedirect) }
    } catch { return null }
  }
  const c = verify<Claims & { n: string; r: string[] }>(id, 'client')
  return c ? { id, name: c.n, redirects: c.r } : null
}
function redirectMatches(c: Client, uri: string) {
  if (c.redirects.includes(uri)) return true
  // loopback redirects may use any port (RFC 8252 §7.3)
  try { const u = new URL(uri); return u.protocol === 'http:' && ['localhost', '127.0.0.1'].includes(u.hostname) && c.redirects.some((r) => { const x = new URL(r); return x.hostname === u.hostname && x.pathname === u.pathname }) } catch { return false }
}
const parseScopes = (s: string | null) => { const want = (s ?? '').split(/\s+/).filter((x) => (SCOPES as readonly string[]).includes(x)); return want.length ? [...new Set(['catalog:read', ...want])] : [...SCOPES] }

// ── authorize ──────────────────────────────────────────────────────────────
const SESSION = 'fur_session'
const readSession = (req: Request) => {
  const raw = (req.headers.get('cookie') ?? '').split(/;\s*/).find((c) => c.startsWith(`${SESSION}=`))?.slice(SESSION.length + 1)
  return verify<Claims & { sub: string; nm: string; role: AccessClaims['role']; sel: string | null }>(raw ? decodeURIComponent(raw) : null, 'session')
}
const PAGE_HEADERS = { 'content-type': 'text/html; charset=utf-8', 'cache-control': 'no-store', 'content-security-policy': "default-src 'self'; style-src 'unsafe-inline'; script-src 'unsafe-inline'; img-src 'self' data:; frame-ancestors 'none'; form-action 'self' https: http://localhost:* http://127.0.0.1:*", 'x-frame-options': 'DENY', 'referrer-policy': 'no-referrer' }

export async function authorizeGet(req: Request): Promise<Response> {
  const q = new URL(req.url).searchParams
  const clientId = q.get('client_id') ?? '', redirect = q.get('redirect_uri') ?? ''
  const client = await resolveClient(clientId)
  // with a bad client or redirect we must not redirect anywhere: show the problem instead
  if (!client) return new Response(donePage('This assistant is not registered with Furnish. Remove the connector and add it again.'), { status: 400, headers: PAGE_HEADERS })
  if (!redirectMatches(client, redirect)) return new Response(donePage('The return address does not match what this assistant registered.'), { status: 400, headers: PAGE_HEADERS })
  const back = (err: string, desc: string) => { const u = new URL(redirect); u.searchParams.set('error', err); u.searchParams.set('error_description', desc); if (q.get('state')) u.searchParams.set('state', q.get('state')!); u.searchParams.set('iss', env.base); return Response.redirect(u.toString(), 302) }
  if (q.get('response_type') !== 'code') return back('unsupported_response_type', 'Only response_type=code is supported.')
  const challenge = q.get('code_challenge') ?? ''
  if (q.get('code_challenge_method') !== 'S256' || !/^[A-Za-z0-9_-]{43,128}$/.test(challenge)) return back('invalid_request', 'PKCE with S256 is required.')
  const resource = q.get('resource')
  if (resource && resource.replace(/\/$/, '') !== resourceUrl()) return back('invalid_target', `This server only issues tokens for ${resourceUrl()}.`)
  const scopes = parseScopes(q.get('scope'))
  const request = sign('request', { cid: client.id, cn: client.name, ru: redirect, ch: challenge, st: q.get('state'), scp: scopes }, 900)
  const sellers = await catalog.sellers().catch(() => [])
  return new Response(signInPage({ client: client.name, scopes, request, session: readSession(req), sellers: sellers.map((s) => ({ id: s.id, label: `${s.name}, ${s.city}` })) }), { headers: PAGE_HEADERS })
}

export async function authorizePost(req: Request): Promise<Response> {
  const f = new URLSearchParams(await req.text())
  const r = verify<Claims & { cid: string; cn: string; ru: string; ch: string; st: string | null; scp: string[] }>(f.get('request'), 'request')
  if (!r) return new Response(donePage('This sign-in page has expired. Go back to your assistant and connect again.'), { status: 400, headers: PAGE_HEADERS })
  const back = new URL(r.ru)
  if (r.st) back.searchParams.set('state', r.st)
  back.searchParams.set('iss', env.base)
  if (f.get('decision') !== 'allow') { back.searchParams.set('error', 'access_denied'); back.searchParams.set('error_description', 'The user said no.'); return Response.redirect(back.toString(), 302) }

  let who = f.get('mode') === 'continue' ? readSession(req) : null
  if (!who) {
    const name = (f.get('name') ?? '').trim().slice(0, 60)
    const role = (['designer', 'homeowner', 'seller'].includes(f.get('role') ?? '') ? f.get('role') : 'designer') as AccessClaims['role']
    if (!name) return new Response(donePage('Please go back and type a name.'), { status: 400, headers: PAGE_HEADERS })
    const acc = await catalog.createAccount({ name, role, seller_id: role === 'seller' ? f.get('seller_id') : null }).catch(() => null)
    if (!acc) return new Response(donePage('Furnish could not create your account just now. Go back and try again in a moment.'), { status: 503, headers: PAGE_HEADERS })
    who = { k: 'session', exp: 0, sub: acc.id, nm: acc.name, role: acc.role, sel: acc.seller_id }
  }
  const allowed = r.scp.filter((s) => s !== 'projects:write' || f.get('allow_write') !== 'no')
  const code = sign('code', { cid: r.cid, ru: r.ru, ch: r.ch, sub: who.sub, nm: who.nm, role: who.role, sel: who.sel, scp: allowed }, CODE_TTL)
  back.searchParams.set('code', code)
  const session = sign('session', { sub: who.sub, nm: who.nm, role: who.role, sel: who.sel }, 30 * 86400)
  return new Response(null, { status: 302, headers: { location: back.toString(), 'set-cookie': `${SESSION}=${encodeURIComponent(session)}; Path=/oauth; Max-Age=${30 * 86400}; HttpOnly; Secure; SameSite=Lax`, 'cache-control': 'no-store' } })
}

// ── token ──────────────────────────────────────────────────────────────────
function pair(c: { sub: string; nm: string; role: AccessClaims['role']; sel: string | null; scp: string[]; cid: string }) {
  const base = { sub: c.sub, nm: c.nm, role: c.role, sel: c.sel, scp: c.scp, cid: c.cid }
  return { access_token: sign('access', { ...base, aud: resourceUrl() }, ACCESS_TTL), token_type: 'Bearer', expires_in: ACCESS_TTL, refresh_token: sign('refresh', base, REFRESH_TTL), scope: c.scp.join(' ') }
}

export async function token(req: Request): Promise<Response> {
  const type = req.headers.get('content-type') ?? ''
  const raw = await req.text()
  const f = type.includes('json') ? new URLSearchParams(Object.entries(JSON.parse(raw || '{}')).map(([k, v]) => [k, String(v)])) : new URLSearchParams(raw)
  const grant = f.get('grant_type')
  if (grant === 'authorization_code') {
    const c = verify<Claims & { cid: string; ru: string; ch: string; sub: string; nm: string; role: AccessClaims['role']; sel: string | null; scp: string[] }>(f.get('code'), 'code')
    if (!c) return oauthError('invalid_grant', 'The code is not valid or has expired.')
    if (f.get('client_id') && f.get('client_id') !== c.cid) return oauthError('invalid_grant', 'The code was issued to a different client.')
    if (f.get('redirect_uri') !== c.ru) return oauthError('invalid_grant', 'redirect_uri does not match the authorization request.')
    const verifier = f.get('code_verifier') ?? ''
    if (createHash('sha256').update(verifier).digest('base64url') !== c.ch) return oauthError('invalid_grant', 'PKCE verification failed.')
    if (!(await catalog.consumeOnce(`code:${c.jti}`))) return oauthError('invalid_grant', 'This code was already used.')
    return json(pair(c))
  }
  if (grant === 'refresh_token') {
    const c = verify<Claims & { sub: string; nm: string; role: AccessClaims['role']; sel: string | null; scp: string[]; cid: string }>(f.get('refresh_token'), 'refresh')
    if (!c) return oauthError('invalid_grant', 'The refresh token is not valid or has expired.')
    if (f.get('client_id') && f.get('client_id') !== c.cid) return oauthError('invalid_grant', 'The refresh token belongs to a different client.')
    // rotation: each refresh token works once; a replayed one is refused
    if (!(await catalog.consumeOnce(`refresh:${c.jti}`))) return oauthError('invalid_grant', 'This refresh token was already used.')
    const asked = f.get('scope') ? parseScopes(f.get('scope')).filter((s) => c.scp.includes(s)) : c.scp
    return json(pair({ ...c, scp: asked }))
  }
  return oauthError('unsupported_grant_type', 'Use authorization_code or refresh_token.')
}

/** Who is calling /mcp, from the bearer token, or null. No database: the signature is the proof. */
export function principal(req: Request): AccessClaims | null {
  const m = /^Bearer\s+(\S+)$/i.exec(req.headers.get('authorization') ?? '')
  const c = verify<AccessClaims>(m?.[1], 'access')
  return c && c.aud === resourceUrl() ? c : null
}
export { json as jsonResponse, oauthError }
// @end
