// @guide:tokens
// Self-contained signed tokens. Each token carries its own facts (who, which scopes, until when) and an
// HMAC signature over them. Checking one needs no database round trip, which suits a serverless MCP server
// where every request may land on a fresh instance. The trade-off: an access token cannot be withdrawn
// before it expires, so access tokens live one hour and refresh tokens rotate.
import { createHmac, timingSafeEqual, randomBytes } from 'node:crypto'
import { env } from '../env.ts'

export type Kind = 'access' | 'refresh' | 'code' | 'client' | 'request' | 'session'
export interface Claims { k: Kind; exp: number; jti?: string; [key: string]: unknown }

const b64 = (s: string | Buffer) => Buffer.from(s).toString('base64url')
const sig = (body: string) => createHmac('sha256', env.tokenSecret).update(body).digest('base64url')

export function sign(kind: Kind, claims: Record<string, unknown>, ttlSeconds: number): string {
  const body = b64(JSON.stringify({ ...claims, k: kind, exp: Math.floor(Date.now() / 1000) + ttlSeconds, jti: randomBytes(9).toString('base64url') }))
  return `fur.${body}.${sig(body)}`
}

/** Returns the claims if the token is genuine, of the expected kind and not expired; otherwise null. */
export function verify<T extends Claims = Claims>(token: string | null | undefined, kind: Kind): T | null {
  if (!token) return null
  const [pre, body, mac] = token.split('.')
  if (pre !== 'fur' || !body || !mac) return null
  const want = Buffer.from(sig(body)), got = Buffer.from(mac)
  if (want.length !== got.length || !timingSafeEqual(want, got)) return null
  let c: T
  try { c = JSON.parse(Buffer.from(body, 'base64url').toString()) } catch { return null }
  if (c.k !== kind || typeof c.exp !== 'number' || c.exp < Date.now() / 1000) return null
  return c
}
// @end
