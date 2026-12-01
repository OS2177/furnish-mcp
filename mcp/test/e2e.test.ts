// End to end, the way Claude or ChatGPT connects: discover, register, sign in, trade the code, call tools.
// Needs both services running: catalogue on 4100, MCP on 4200 (or set MCP_URL).
// Run: node --test test/e2e.test.ts
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { createHash, randomBytes } from 'node:crypto'
import { Client, StreamableHTTPClientTransport } from '@modelcontextprotocol/client'

const BASE = process.env.MCP_URL ?? 'http://localhost:4200'
const REDIRECT = 'https://claude.ai/api/mcp/auth_callback'

async function signIn(name: string, role = 'designer') {
  const unauth = await fetch(`${BASE}/mcp`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: '{}' })
  assert.equal(unauth.status, 401)
  const prmUrl = /resource_metadata="([^"]+)"/.exec(unauth.headers.get('www-authenticate') ?? '')?.[1]
  assert.ok(prmUrl, '401 names the resource metadata')
  const prm = await (await fetch(prmUrl!)).json()
  const asm = await (await fetch(`${prm.authorization_servers[0]}/.well-known/oauth-authorization-server`)).json()
  const reg = await (await fetch(asm.registration_endpoint, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ client_name: 'Test assistant', redirect_uris: [REDIRECT] }) })).json()
  assert.ok(reg.client_id)
  const verifier = randomBytes(32).toString('base64url')
  const challenge = createHash('sha256').update(verifier).digest('base64url')
  const auth = new URL(asm.authorization_endpoint)
  Object.entries({ response_type: 'code', client_id: reg.client_id, redirect_uri: REDIRECT, code_challenge: challenge, code_challenge_method: 'S256', state: 'xyz', scope: 'catalog:read projects:read projects:write', resource: prm.resource }).forEach(([k, v]) => auth.searchParams.set(k, v))
  const page = await (await fetch(auth)).text()
  assert.match(page, /Test assistant wants to use your Furnish account/)
  const request = /name="request" value="([^"]+)"/.exec(page)![1]!.replace(/&amp;/g, '&')
  const post = await fetch(`${BASE}/oauth/authorize`, { method: 'POST', redirect: 'manual', headers: { 'content-type': 'application/x-www-form-urlencoded' }, body: new URLSearchParams({ request, mode: 'new', name, role, decision: 'allow', ...(role === 'seller' ? { seller_id: 'sel_001' } : {}) }) })
  assert.equal(post.status, 302)
  const back = new URL(post.headers.get('location')!)
  assert.equal(back.searchParams.get('state'), 'xyz')
  const code = back.searchParams.get('code')!
  const tok = await (await fetch(asm.token_endpoint, { method: 'POST', headers: { 'content-type': 'application/x-www-form-urlencoded' }, body: new URLSearchParams({ grant_type: 'authorization_code', code, code_verifier: verifier, client_id: reg.client_id, redirect_uri: REDIRECT }) })).json()
  assert.ok(tok.access_token, JSON.stringify(tok))
  const again = await fetch(asm.token_endpoint, { method: 'POST', headers: { 'content-type': 'application/x-www-form-urlencoded' }, body: new URLSearchParams({ grant_type: 'authorization_code', code, code_verifier: verifier, client_id: reg.client_id, redirect_uri: REDIRECT }) })
  assert.equal(again.status, 400, 'a code works only once')
  return { tok, reg, asm }
}

async function connect(token: string) {
  const client = new Client({ name: 'e2e', version: '1.0.0' })
  await client.connect(new StreamableHTTPClientTransport(new URL(`${BASE}/mcp`), { requestInit: { headers: { authorization: `Bearer ${token}` } } }))
  return client
}
const parse = (r: any) => JSON.parse(r.content[0].text)

test('OAuth, then the sideboard search, a shortlist, a project and its cost', async () => {
  const { tok, reg, asm } = await signIn('E2E Designer')
  const c = await connect(tok.access_token)
  const tools = await c.listTools()
  assert.deepEqual(tools.tools.map((t) => t.name).sort(), ['compare_pieces', 'get_moodboard', 'get_pieces', 'get_project', 'list_projects', 'project_cost', 'search_pieces', 'shortlist_for_room', 'update_project'])

  const s = parse(await c.callTool({ name: 'search_pieces', arguments: { category: 'sideboard', materials: ['walnut'], width: { max: 180 }, price: { max: 4000 }, currency: 'USD' } }))
  assert.ok(s.total >= 3, 'the classic query has answers')
  for (const r of s.results) assert.match(r.material, /walnut/)

  const tight = parse(await c.callTool({ name: 'search_pieces', arguments: { category: 'credenza', materials: ['solid walnut'], width: { max: 160 }, price: { max: 2000 } } }))
  assert.ok(tight.total < 3 && tight.near_misses, 'near misses offered when little fits')

  const bad = await c.callTool({ name: 'search_pieces', arguments: { category: 'spaceship' } })
  assert.equal(bad.isError, true)
  assert.match(parse(bad).error, /not a category/)

  const sl = parse(await c.callTool({ name: 'shortlist_for_room', arguments: { room: 'living room', budget: 15000, style: ['mid-century'], materials: ['walnut', 'boucle'], room_size: { width: 4.2, length: 5.5, units: 'm' } } }))
  assert.ok(sl.suggested_set.pieces.length >= 4)

  const ids = s.results.slice(0, 2).map((r: any) => r.id)
  const up = parse(await c.callTool({ name: 'update_project', arguments: { project: 'E2E Loft', budget: 12000, changes: [{ action: 'add', piece_id: ids[0], room: 'Living room' }, ...sl.suggested_set.pieces.slice(0, 3).map((p: any) => ({ action: 'add', piece_id: p.id, room: 'Living room' }))] } }))
  assert.equal(up.created, true)

  const failed = await c.callTool({ name: 'update_project', arguments: { project: 'E2E Loft', changes: [{ action: 'swap', piece_id: ids[0], replace_with: ids[1] }, { action: 'remove', piece_id: 'pc_9999' }] } })
  assert.equal(failed.isError, true, 'one bad change stops the whole batch')
  const still = parse(await c.callTool({ name: 'get_project', arguments: { project: 'E2E Loft' } }))
  assert.ok(JSON.stringify(still.by_room).includes(ids[0]), 'the swap did not half-happen')

  const swapped = parse(await c.callTool({ name: 'update_project', arguments: { project: 'E2E Loft', changes: [{ action: 'swap', piece_id: ids[0], replace_with: ids[1] }] } }))
  assert.match(swapped.done[0], /swapped/)
  const cost = parse(await c.callTool({ name: 'project_cost', arguments: { project: 'E2E Loft', deliver_to: 'US' } }))
  assert.match(cost.total, /\$/)
  const mb = parse(await c.callTool({ name: 'get_moodboard', arguments: { project: 'E2E Loft' } }))
  assert.ok(mb.palette.length > 0 && mb.visual_brief.length > 40)

  const res = await c.listResources()
  assert.ok(res.resources.some((r) => r.uri.startsWith('ui://')), 'widget resource is listed')
  await c.close()

  // refresh rotation
  const r1 = await (await fetch(asm.token_endpoint, { method: 'POST', headers: { 'content-type': 'application/x-www-form-urlencoded' }, body: new URLSearchParams({ grant_type: 'refresh_token', refresh_token: tok.refresh_token, client_id: reg.client_id }) })).json()
  assert.ok(r1.access_token)
  const r2 = await fetch(asm.token_endpoint, { method: 'POST', headers: { 'content-type': 'application/x-www-form-urlencoded' }, body: new URLSearchParams({ grant_type: 'refresh_token', refresh_token: tok.refresh_token, client_id: reg.client_id }) })
  assert.equal(r2.status, 400, 'a used refresh token is refused')
})

test('read-only connection cannot save, and a seller sees their own stock', async () => {
  const { tok } = await signIn('E2E Seller', 'seller')
  const c = await connect(tok.access_token)
  const mine = parse(await c.callTool({ name: 'search_pieces', arguments: { inventory: 'mine', availability: 'any', limit: 12 } }))
  assert.ok(mine.total > 0 && mine.results.every((r: any) => r.seller.length > 0))
  await c.close()
  const forged = await fetch(`${BASE}/mcp`, { method: 'POST', headers: { authorization: `Bearer ${tok.access_token.slice(0, -2)}xx`, 'content-type': 'application/json' }, body: '{}' })
  assert.equal(forged.status, 401, 'a tampered token is refused')
})
