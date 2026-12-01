// @guide:catalog-client
// The only way the MCP server reaches data: plain HTTP calls to the catalogue service. Swapping the mock
// for the real platform later means changing this file and nothing above it.
import { env } from './env.ts'

export interface Material { name: string; family: string; construction: string; finish: string | null }
export interface Seller { id: string; name: string; kind: string; city: string; country: string; currency: string; ships_to: string[]; verified: boolean }
export interface Piece {
  id: string; title: string; category: string; category_synonyms: string[]; designer: string; seller_id: string; seller: Seller
  year: number; period: string; styles: string[]; materials: Material[]
  dimensions_cm: { width: number; depth: number; height: number; extended_width?: number; seat_height?: number }
  weight_kg: number; price: { amount: number; currency: string; price_on_request: boolean }
  availability: 'in_stock' | 'made_to_order' | 'reserved' | 'sold'; quantity: number; lead_time_weeks: number | null
  condition: string; description: string; listed_at: string; images: { view: string; url: string; width: number; height: number }[]
}
export interface SearchResponse { total: number; offset: number; limit: number; next_offset: number | null; items: Piece[]; facets: Record<string, Record<string, number>> }
export interface ProjectItem { piece_id: string; room: string; note: string | null; quantity: number; price_at_save: { amount: number; currency: string } | null; added_at: string }
export interface Project { id: string; name: string; client: string | null; budget: number | null; currency: string; brief: Record<string, unknown>; items: ProjectItem[]; version: number; created_at: string; updated_at: string }
export interface Account { id: string; name: string; role: 'designer' | 'homeowner' | 'seller'; seller_id: string | null }

/** A failure from the catalogue, kept with its code so tools can turn it into advice for the model. */
export class CatalogError extends Error {
  status: number; code: string; detail?: unknown
  constructor(status: number, code: string, message: string, detail?: unknown) { super(message); this.status = status; this.code = code; this.detail = detail }
}

async function call<T>(path: string, init: { method?: string; body?: unknown; account?: string } = {}): Promise<T> {
  const res = await fetch(`${env.catalog}${path}`, {
    method: init.method ?? 'GET',
    headers: { 'content-type': 'application/json', 'x-service-key': env.catalogKey, ...(init.account ? { 'x-account-id': init.account } : {}) },
    body: init.body === undefined ? undefined : JSON.stringify(init.body),
    signal: AbortSignal.timeout(8000),
  }).catch((e) => { throw new CatalogError(503, 'unavailable', `The catalogue did not answer (${(e as Error).name}).`) })
  const data = await res.json().catch(() => null) as any
  if (!res.ok) throw new CatalogError(res.status, data?.error?.code ?? 'error', data?.error?.message ?? `catalogue ${res.status}`, data?.error?.detail)
  return data as T
}

export type SearchParams = Record<string, string | number | string[] | undefined>
const qs = (p: SearchParams) => {
  const u = new URLSearchParams()
  for (const [k, v] of Object.entries(p)) if (v !== undefined && v !== '' && !(Array.isArray(v) && !v.length)) u.set(k, Array.isArray(v) ? v.join(',') : String(v))
  return u.toString()
}

export const catalog = {
  search: (p: SearchParams) => call<SearchResponse>(`/v1/pieces?${qs(p)}`),
  piece: (id: string) => call<Piece>(`/v1/pieces/${encodeURIComponent(id)}`),
  many: async (ids: string[]) => ids.length ? (await call<SearchResponse>(`/v1/pieces?${qs({ ids, limit: 100 })}`)).items : [],
  sellers: () => call<Seller[]>('/v1/sellers'),
  fx: async () => (await call<{ rates: Record<string, number> }>('/v1/fx')).rates,
  createAccount: (a: { name: string; role: string; seller_id?: string | null }) => call<Account>('/v1/accounts', { method: 'POST', body: a }),
  account: (id: string) => call<Account>(`/v1/accounts/${encodeURIComponent(id)}`),
  consumeOnce: async (jti: string) => (await call<{ fresh: boolean }>('/v1/oauth/consume', { method: 'POST', body: { jti } })).fresh,
  projects: (account: string) => call<Project[]>('/v1/projects', { account }),
  project: (account: string, id: string) => call<Project>(`/v1/projects/${encodeURIComponent(id)}`, { account }),
  createProject: (account: string, p: { name: string; client?: string | null; budget?: number | null; currency?: string; brief?: Record<string, unknown> }) => call<Project>('/v1/projects', { method: 'POST', body: p, account }),
  updateProject: (account: string, id: string, patch: Record<string, unknown>) => call<Project>(`/v1/projects/${encodeURIComponent(id)}`, { method: 'PATCH', body: patch, account }),
  applyChanges: (account: string, id: string, ops: unknown[]) => call<Project>(`/v1/projects/${encodeURIComponent(id)}/changes`, { method: 'POST', body: { ops }, account }),
}
// @end
