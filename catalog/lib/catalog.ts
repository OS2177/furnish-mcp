import piecesJson from '../data/pieces.json' with { type: 'json' }
import sellersJson from '../data/sellers.json' with { type: 'json' }
import fxJson from '../data/fx.json' with { type: 'json' }
import type { Availability, Piece, Seller } from './types.ts'

export const pieces = piecesJson as Piece[]
export const sellers = sellersJson as Seller[]
export const fx = fxJson as Record<string, number>
const byId = new Map(pieces.map((p) => [p.id, p]))
const sellerById = new Map(sellers.map((s) => [s.id, s]))
export const piece = (id: string) => byId.get(id) ?? null
export const seller = (id: string) => sellerById.get(id) ?? null

export const CATEGORIES = [...new Set(pieces.map((p) => p.category))]
export const convert = (amount: number, from: string, to: string) => {
  if (!fx[from] || !fx[to]) throw new Error(`unknown currency ${!fx[from] ? from : to}`)
  return (amount * fx[from]!) / fx[to]!
}

export interface Query {
  q?: string; category?: string[]; material?: string[]; material_family?: string[]; construction?: string[]
  width_min?: number; width_max?: number; depth_min?: number; depth_max?: number; height_min?: number; height_max?: number
  price_min?: number; price_max?: number; currency?: string
  period?: string[]; style?: string[]; designer?: string; seller?: string[]; country?: string[]; city?: string[]; ships_to?: string
  availability?: Availability[]; condition?: string[]; ids?: string[]
  sort?: 'relevance' | 'price_asc' | 'price_desc' | 'newest' | 'width_asc' | 'width_desc'
  limit?: number; offset?: number
}

const lc = (s: string) => s.toLowerCase()
function matches(p: Piece, q: Query, cur: string): boolean {
  if (q.ids && !q.ids.includes(p.id)) return false
  if (q.category?.length && !q.category.includes(p.category)) return false
  const main = p.materials[0]!
  if (q.material?.length && !p.materials.some((m) => q.material!.includes(m.name))) return false
  if (q.material_family?.length && !p.materials.some((m) => q.material_family!.includes(m.family))) return false
  // construction applies to the primary material: "solid walnut" means the carcass, not a walnut knob
  if (q.construction?.length && !q.construction.includes(main.construction)) return false
  const d = p.dimensions_cm
  if (q.width_min != null && d.width < q.width_min) return false
  if (q.width_max != null && d.width > q.width_max) return false
  if (q.depth_min != null && d.depth < q.depth_min) return false
  if (q.depth_max != null && d.depth > q.depth_max) return false
  if (q.height_min != null && d.height < q.height_min) return false
  if (q.height_max != null && d.height > q.height_max) return false
  if (q.price_min != null || q.price_max != null) {
    if (p.price.price_on_request) return false
    const v = convert(p.price.amount, p.price.currency, cur)
    if (q.price_min != null && v < q.price_min) return false
    if (q.price_max != null && v > q.price_max) return false
  }
  if (q.period?.length && !q.period.includes(p.period)) return false
  if (q.style?.length && !p.styles.some((s) => q.style!.includes(s))) return false
  if (q.designer && !lc(p.designer).includes(lc(q.designer))) return false
  if (q.availability?.length && !q.availability.includes(p.availability)) return false
  if (q.condition?.length && !q.condition.includes(p.condition)) return false
  const s = seller(p.seller_id)!
  if (q.seller?.length && !q.seller.includes(s.id)) return false
  if (q.country?.length && !q.country.includes(s.country)) return false
  if (q.city?.length && !q.city.map(lc).includes(lc(s.city))) return false
  if (q.ships_to && !s.ships_to.includes('worldwide') && !s.ships_to.includes(q.ships_to)) return false
  if (q.q) {
    const hay = lc([p.title, p.description, p.designer, s.name, p.category, ...p.category_synonyms, ...p.styles, ...p.materials.map((m) => m.name)].join(' '))
    if (!lc(q.q).split(/\s+/).filter(Boolean).every((w) => hay.includes(w))) return false
  }
  return true
}

function score(p: Piece, q: Query): number {
  // relevance: available first, verified sellers, then newer listings; text hits in the title count double
  let n = p.availability === 'in_stock' ? 3 : p.availability === 'made_to_order' ? 2 : p.availability === 'reserved' ? 1 : 0
  if (seller(p.seller_id)!.verified) n += 0.5
  if (q.q && lc(q.q).split(/\s+/).some((w) => lc(p.title).includes(w))) n += 2
  return n + Date.parse(p.listed_at) / 1e13
}

export function search(q: Query) {
  const cur = q.currency ?? 'USD'
  const all = pieces.filter((p) => matches(p, q, cur))
  const usd = (p: Piece) => (p.price.price_on_request ? Infinity : convert(p.price.amount, p.price.currency, 'USD'))
  const sorters: Record<string, (a: Piece, b: Piece) => number> = {
    relevance: (a, b) => score(b, q) - score(a, q),
    price_asc: (a, b) => usd(a) - usd(b), price_desc: (a, b) => usd(b) - usd(a),
    newest: (a, b) => b.listed_at.localeCompare(a.listed_at),
    width_asc: (a, b) => a.dimensions_cm.width - b.dimensions_cm.width, width_desc: (a, b) => b.dimensions_cm.width - a.dimensions_cm.width,
  }
  all.sort(sorters[q.sort ?? 'relevance'] ?? sorters.relevance!)
  const offset = Math.max(0, q.offset ?? 0)
  const limit = Math.min(100, Math.max(1, q.limit ?? 20))
  const count = (f: (p: Piece) => string[]) => { const m: Record<string, number> = {}; for (const p of all) for (const k of new Set(f(p))) m[k] = (m[k] ?? 0) + 1; return m }
  return {
    total: all.length, offset, limit,
    next_offset: offset + limit < all.length ? offset + limit : null,
    items: all.slice(offset, offset + limit).map(withSeller),
    facets: {
      category: count((p) => [p.category]), material: count((p) => [p.materials[0]!.name]), period: count((p) => [p.period]),
      availability: count((p) => [p.availability]), country: count((p) => [seller(p.seller_id)!.country]),
    },
  }
}

export const withSeller = (p: Piece) => ({ ...p, seller: seller(p.seller_id), images: images(p.id) })
export const images = (id: string) => {
  const base = process.env.PUBLIC_URL ?? ''
  return ['front', 'detail', 'room'].map((view) => ({ view, url: `${base}/v1/images/${id}/${view}.svg`, width: 2400, height: view === 'room' ? 1600 : 1800 }))
}
