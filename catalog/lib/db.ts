// @guide:storage
// Accounts and projects live in a private Vercel Blob store, one JSON document each, owned by this
// catalogue service alone. Each project is one document, so a batch of changes lands in one write.
// Writes are conditional on the document's ETag: if someone else saved in between, the write is refused
// and the caller re-reads and retries. That is optimistic concurrency, the same idea as a version column.
import { randomBytes } from 'node:crypto'
import { get, put, del, list, BlobPreconditionFailedError } from '@vercel/blob'
import type { Account, Project, ProjectItem } from './types.ts'

export const newId = (prefix: string) => `${prefix}_${randomBytes(9).toString('base64url')}`
const tags = new WeakMap<object, string>()
const enc = (s: string) => s.replace(/[^A-Za-z0-9_-]/g, '_')

async function read<T extends object>(path: string): Promise<T | null> {
  const r = await get(path, { access: 'private', useCache: false })
  if (!r || r.statusCode !== 200) return null
  const v = JSON.parse(await new Response(r.stream).text()) as T
  tags.set(v, r.blob.etag)
  return v
}
async function write(path: string, v: object, opts: { ifMatch?: string; create?: boolean } = {}) {
  const r = await put(path, JSON.stringify(v), { access: 'private', contentType: 'application/json', addRandomSuffix: false, allowOverwrite: !opts.create, ...(opts.ifMatch ? { ifMatch: opts.ifMatch } : {}) })
  return r.etag
}

export async function createAccount(a: Pick<Account, 'name' | 'role' | 'seller_id'>): Promise<Account> {
  const acc: Account = { id: newId('acc'), ...a, created_at: new Date().toISOString() }
  await write(`acc/${acc.id}.json`, acc, { create: true })
  return acc
}
export const getAccount = (id: string) => read<Account>(`acc/${enc(id)}.json`)

const projectPath = (account: string, id: string) => `prj/${enc(account)}/${enc(id)}.json`
export async function listProjects(account: string): Promise<Project[]> {
  const { blobs } = await list({ prefix: `prj/${enc(account)}/`, limit: 200 })
  const all = (await Promise.all(blobs.map((b) => read<Project>(b.pathname)))).filter((p): p is Project => !!p)
  return all.sort((a, b) => b.updated_at.localeCompare(a.updated_at))
}
/** The path holds the account id, so one account can never open another's project. */
export const getProject = (account: string, id: string) => read<Project>(projectPath(account, id))

export async function createProject(account: string, p: { name: string; client?: string | null; budget?: number | null; currency?: string; brief?: Record<string, unknown> }): Promise<Project> {
  const now = new Date().toISOString()
  const prj: Project = { id: newId('prj'), account_id: account, name: p.name, client: p.client ?? null, budget: p.budget ?? null, currency: p.currency ?? 'USD', brief: p.brief ?? {}, items: [], version: 1, created_at: now, updated_at: now }
  await write(projectPath(account, prj.id), prj, { create: true })
  return prj
}
/** Saves only if the project is unchanged since it was read. Returns null when someone else got there first. */
export async function saveProject(account: string, p: Project, patch: Partial<Pick<Project, 'name' | 'client' | 'budget' | 'currency' | 'brief' | 'items'>>): Promise<Project | null> {
  const next: Project = { ...p, ...patch, version: p.version + 1, updated_at: new Date().toISOString() }
  try { tags.set(next, await write(projectPath(account, p.id), next, { ifMatch: tags.get(p) })); return next }
  catch (e) { if (e instanceof BlobPreconditionFailedError) return null; throw e }
}
export async function deleteProject(account: string, id: string): Promise<boolean> {
  await del(projectPath(account, id)); return true
}
/** OAuth codes and refresh tokens are single use: the first write of this marker wins. */
export async function consumeOnce(jti: string): Promise<boolean> {
  try { await write(`used/${enc(jti)}`, { at: Date.now() }, { create: true }); return true }
  catch (e) { if (/exist|precondition|overwrite/i.test(String((e as Error).message))) return false; throw e }
}
export type { ProjectItem }
