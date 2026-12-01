// @guide:search
// search_pieces: the tool behind "Find me a walnut sideboard under 180 cm wide for under $4,000."
// 1. Interpret: designer words → exact catalogue filters (vocab.ts). Unknown words fail loudly with options.
// 2. Enforce: the backend applies every limit. Results never break what the designer asked for.
// 3. Shape: compact rows, a total, and a cursor for the next page.
// 4. Recover: if fewer than three fit, try loosening one limit at a time and report what each would add,
//    so the model can ask "two more if you allow 185 cm?" instead of silently widening the search.
import { createHash } from 'node:crypto'
import { z } from 'zod'
import { catalog, type Piece, type SearchParams } from '../catalog.ts'
import * as V from '../vocab.ts'
import { row, card, convert, money } from '../shape.ts'
import { defineTool, ToolError, type Ctx } from './types.ts'

const range = z.object({ min: z.number().positive().optional(), max: z.number().positive().optional() })

export const searchInput = z.object({
  category: z.string().optional().describe('Kind of piece in any common word: "sideboard", "credenza", "tv stand", "armchair", "pendant", "rug".'),
  materials: z.array(z.string()).max(4).optional().describe('At least one must appear. "walnut" matches solid wood and veneer; "solid walnut" or "walnut veneer" narrows it. Families work too: "wood", "stone", "metal", "textile".'),
  width: range.optional().describe('Overall width, the long side seen from the front. "under 180 cm wide" is {"max": 180}.'),
  depth: range.optional().describe('Front to back.'),
  height: range.optional().describe('Floor to top.'),
  units: z.enum(['cm', 'in']).default('cm').describe('Units for width, depth and height, and for sizes in the results.'),
  price: range.optional().describe('Price per piece, in `currency`. Listings in other currencies are converted at fixed rates.'),
  currency: z.string().default('USD').describe('ISO code or symbol: USD, EUR, GBP, $, €, £.'),
  period: z.array(z.string()).optional().describe('Decades or eras: "1960s", "mid-century", "vintage", "contemporary", "art deco", "1972".'),
  style: z.array(z.string()).optional().describe(`Style words: ${V.STYLES.join(', ')}.`),
  query: z.string().optional().describe('Free words to match in title, maker, seller and description, e.g. a designer or gallery name or "fluted".'),
  location: z.object({ city: z.string().optional(), country: z.string().length(2).optional().describe('ISO country code, e.g. BE, US, DK.'), ships_to: z.enum(['europe', 'uk', 'north_america', 'asia_pacific']).optional() }).optional(),
  availability: z.enum(['available', 'in_stock', 'any']).default('available').describe('available (default) = in stock or made to order. in_stock = ready to ship. any = also reserved and sold, for research.'),
  inventory: z.enum(['all', 'mine']).default('all').describe('mine = only the signed-in seller’s own listings.'),
  similar_to: z.string().optional().describe('A piece id. Finds pieces like it (same kind, similar size, material and price). Other filters still apply.'),
  sort: z.enum(['best_match', 'price_low', 'price_high', 'newest', 'narrowest', 'widest']).default('best_match'),
  limit: z.number().int().min(1).max(12).default(6).describe('How many to return. Keep it small; ask for the next page with cursor.'),
  cursor: z.string().optional().describe('From next_cursor of the previous call with the same filters.'),
})
export type SearchArgs = z.infer<typeof searchInput>

interface Plan { params: SearchParams; said: string[]; unit: 'cm' | 'in'; cur: string }

/** Designer words → backend parameters, plus a plain list of how each was understood. */
export async function interpret(a: SearchArgs, ctx: Ctx): Promise<Plan> {
  const cur = V.currency(a.currency)
  if (!['USD', 'EUR', 'GBP', 'DKK', 'SEK', 'JPY', 'AUD', 'CAD'].includes(cur)) throw new ToolError(`Currency "${a.currency}" is not supported.`, { supported: ['USD', 'EUR', 'GBP', 'DKK', 'SEK', 'JPY', 'AUD', 'CAD'] })
  const p: SearchParams = { currency: cur }
  const said: string[] = []
  if (a.category) {
    const c = V.category(a.category)
    if (!c.id) throw new ToolError(`"${a.category}" is not a category in the catalogue.`, { categories: Object.keys(V.CATEGORIES), tip: 'Pick the nearest one, or leave category out and put the word in query.' })
    p.category = c.id; said.push(`category ${c.id.replace('_', ' ')}${c.id !== a.category.toLowerCase() ? ` (from "${a.category}")` : ''}`)
  }
  if (a.materials?.length) {
    const mats: string[] = [], fams: string[] = [], cons = new Set<string>()
    for (const w of a.materials) {
      const m = V.material(w)
      if (m.unknown) throw new ToolError(`"${w}" is not a material the catalogue knows.`, { materials: V.MATERIALS, families: ['wood', 'stone', 'metal', 'textile', 'natural fibre'] })
      if (m.material) mats.push(m.material); if (m.family) fams.push(m.family); if (m.construction) cons.add(m.construction)
    }
    if (mats.length) p.material = mats
    if (fams.length) p.material_family = fams
    if (cons.size) p.construction = [...cons]
    said.push(`material ${a.materials.join(' or ')}${cons.size ? '' : mats.some((m) => ['walnut', 'oak', 'teak', 'rosewood', 'ash', 'elm', 'cherry', 'beech'].includes(m)) ? ' (solid or veneer)' : ''}`)
  }
  const u = a.units
  for (const k of ['width', 'depth', 'height'] as const) {
    const r = a[k]; if (!r) continue
    if (r.min !== undefined) p[`${k}_min`] = +V.toCm(r.min, u)!.toFixed(1)
    if (r.max !== undefined) p[`${k}_max`] = +V.toCm(r.max, u)!.toFixed(1)
    said.push(`${k} ${r.min !== undefined ? `≥ ${r.min}` : ''}${r.min !== undefined && r.max !== undefined ? ' and ' : ''}${r.max !== undefined ? `≤ ${r.max}` : ''} ${u}${u === 'in' ? ` (${[r.min, r.max].filter((x) => x !== undefined).map((x) => (x! * V.IN).toFixed(0) + ' cm').join('–')})` : ''}`)
  }
  if (a.price) {
    if (a.price.min !== undefined) p.price_min = a.price.min
    if (a.price.max !== undefined) p.price_max = a.price.max
    said.push(`price ${a.price.min !== undefined ? `from ${money(a.price.min, cur)} ` : ''}${a.price.max !== undefined ? `up to ${money(a.price.max, cur)}` : ''} (other currencies converted)`)
  }
  if (a.period?.length) {
    const r = V.periods(a.period)
    if (r.unknown.length) throw new ToolError(`Period "${r.unknown.join(', ')}" is not recognised.`, { periods: V.PERIODS, also: ['mid-century', 'vintage', 'antique', 'art deco', 'a year like 1968'] })
    p.period = r.ids; said.push(`period ${r.ids.join(', ')}`)
  }
  if (a.style?.length) {
    const bad = a.style.filter((s) => !V.STYLES.includes(s.toLowerCase()))
    if (bad.length) throw new ToolError(`Style "${bad.join(', ')}" is not one of the catalogue's styles.`, { styles: V.STYLES, tip: 'Put other style words in query instead.' })
    p.style = a.style.map((s) => s.toLowerCase()); said.push(`style ${a.style.join(' or ')}`)
  }
  if (a.query) { p.q = a.query; said.push(`words "${a.query}"`) }
  if (a.location?.city) { p.city = a.location.city; said.push(`in ${a.location.city}`) }
  if (a.location?.country) { p.country = a.location.country.toUpperCase(); said.push(`country ${a.location.country.toUpperCase()}`) }
  if (a.location?.ships_to) { p.ships_to = a.location.ships_to; said.push(`ships to ${a.location.ships_to.replace('_', ' ')}`) }
  p.availability = a.availability === 'available' ? ['in_stock', 'made_to_order'] : a.availability === 'in_stock' ? ['in_stock'] : undefined
  said.push(a.availability === 'available' ? 'available now or made to order' : a.availability === 'in_stock' ? 'in stock only' : 'any status, including sold')
  if (a.inventory === 'mine') {
    if (!ctx.account) throw new ToolError('Sign in to search your own inventory.')
    if (ctx.account.role !== 'seller' || !ctx.account.seller_id) throw new ToolError('Only seller accounts have their own inventory. This account is a ' + ctx.account.role + ' account.', { tip: 'Search with inventory "all".' })
    p.seller = [ctx.account.seller_id]; said.push('your own listings only')
  }
  p.sort = ({ best_match: 'relevance', price_low: 'price_asc', price_high: 'price_desc', newest: 'newest', narrowest: 'width_asc', widest: 'width_desc' } as const)[a.sort]
  return { params: p, said, unit: u, cur }
}

const hash = (p: SearchParams) => createHash('sha1').update(JSON.stringify({ ...p, offset: undefined, limit: undefined })).digest('base64url').slice(0, 8)
const encodeCursor = (o: number, h: string) => Buffer.from(JSON.stringify({ o, h })).toString('base64url')
function decodeCursor(c: string, h: string): number {
  try { const x = JSON.parse(Buffer.from(c, 'base64url').toString()); if (x.h !== h) throw 0; return Number(x.o) || 0 }
  catch { throw new ToolError('This cursor belongs to a different search. Run the search again without cursor, or with the same filters as before.') }
}

/** How far a near-miss piece is from what was asked, in plain words. */
function missedBy(p: Piece, params: SearchParams, cur: string, unit: 'cm' | 'in'): string[] {
  const out: string[] = []
  const f = (cm: number) => (unit === 'in' ? `${(cm / V.IN).toFixed(1)} in` : `${Math.round(cm)} cm`)
  const d = p.dimensions_cm
  for (const k of ['width', 'depth', 'height'] as const) {
    const max = params[`${k}_max`] as number | undefined, min = params[`${k}_min`] as number | undefined
    if (max !== undefined && d[k] > max) out.push(`${f(d[k] - max)} too ${k === 'width' ? 'wide' : k === 'depth' ? 'deep' : 'tall'}`)
    if (min !== undefined && d[k] < min) out.push(`${f(min - d[k])} too ${k === 'width' ? 'narrow' : k === 'depth' ? 'shallow' : 'low'}`)
  }
  const v = p.price.price_on_request ? null : convert(p.price.amount, p.price.currency, cur)
  if (params.price_max !== undefined && (v === null || v > (params.price_max as number))) out.push(v === null ? 'price on request' : `${money(v - (params.price_max as number), cur)} over budget`)
  const mats = params.material as string[] | undefined
  if (mats && !p.materials.some((m) => mats.includes(m.name))) out.push(`${p.materials[0]!.name}, not ${mats.join('/')}`)
  const cons = params.construction as string[] | undefined
  if (cons && !cons.includes(p.materials[0]!.construction)) out.push(`${p.materials[0]!.construction}, not ${cons.join('/')}`)
  if (params.period && !(params.period as string[]).includes(p.period)) out.push(`from the ${p.period}`)
  if (params.availability && !(params.availability as string[]).includes(p.availability)) out.push(p.availability)
  return out
}

/** Loosen one limit at a time; report what each would add. Never changes the main results. */
async function nearMisses(plan: Plan) {
  const p = plan.params
  const tries: { change: string; params: SearchParams }[] = []
  const f = (cm: number) => (plan.unit === 'in' ? `${(cm / V.IN).toFixed(0)} in` : `${Math.round(cm)} cm`)
  for (const k of ['width', 'depth', 'height'] as const) {
    const max = p[`${k}_max`] as number | undefined
    if (max !== undefined) tries.push({ change: `${k} up to ${f(max * 1.1)}`, params: { ...p, [`${k}_max`]: +(max * 1.1).toFixed(1) } })
  }
  if (p.price_max !== undefined) tries.push({ change: `price up to ${money((p.price_max as number) * 1.2, plan.cur)}`, params: { ...p, price_max: Math.round((p.price_max as number) * 1.2) } })
  if (p.construction) tries.push({ change: 'solid or veneer', params: { ...p, construction: undefined } })
  if (p.material) tries.push({ change: 'any wood, not only ' + (p.material as string[]).join('/'), params: { ...p, material: undefined, material_family: ['wood'] } })
  if (p.period) tries.push({ change: 'any period', params: { ...p, period: undefined } })
  if (p.style) tries.push({ change: 'any style', params: { ...p, style: undefined } })
  if (p.city || p.country) tries.push({ change: 'anywhere', params: { ...p, city: undefined, country: undefined } })
  if ((p.availability as string[] | undefined)?.length === 1) tries.push({ change: 'made to order as well', params: { ...p, availability: ['in_stock', 'made_to_order'] } })
  const runs = await Promise.all(tries.map(async (t) => ({ ...t, r: await catalog.search({ ...t.params, limit: 3, offset: 0 }) })))
  const base = (await catalog.search({ ...p, limit: 1 })).total
  const useful = runs.map((x) => ({ change: x.change, adds: x.r.total - base, r: x.r })).filter((x) => x.adds > 0).sort((a, b) => b.adds - a.adds)
  const seen = new Set<string>()
  const closest = useful.flatMap((x) => x.r.items).filter((it) => !seen.has(it.id) && seen.add(it.id)).slice(0, 3)
  return {
    relaxations: useful.slice(0, 4).map((x) => ({ change: x.change, adds: x.adds })),
    closest: closest.map((it) => ({ ...row(it, plan.cur, plan.unit), misses_by: missedBy(it, p, plan.cur, plan.unit) })),
    pieces: closest,
  }
}

export const searchPieces = defineTool({
  name: 'search_pieces',
  title: 'Search pieces',
  scope: 'catalog:read',
  widget: 'pieces',
  annotations: { readOnlyHint: true, openWorldHint: false },
  description: [
    'Find furniture, lighting and rugs from independent galleries, studios and makers that meet exact requirements.',
    'Use it for any concrete request, e.g. "walnut sideboard under 180 cm wide for under $4,000" becomes',
    'category "sideboard", materials ["walnut"], width {max: 180}, price {max: 4000}, currency "USD".',
    'Every filter is a hard limit the catalogue enforces, so results always fit.',
    'Defaults: only pieces available now or made to order, best match first, 6 results.',
    'If fewer than 3 fit, the answer includes near_misses: which single limit to loosen and how many pieces that adds. Offer those to the user; do not loosen limits yourself.',
    'For a whole room from a brief, use shortlist_for_room instead. For full specs and pictures of a result, use get_pieces.',
  ].join(' '),
  input: searchInput,
  async run(a, ctx) {
    let plan = await interpret(a, ctx)
    if (a.similar_to) {
      const ref = await catalog.piece(a.similar_to).catch(() => { throw new ToolError(`No piece with id ${a.similar_to}. Use an id from a previous result.`) })
      const p = plan.params
      p.category ??= ref.category
      if (!a.width) { p.width_min = Math.round(ref.dimensions_cm.width * 0.85); p.width_max = Math.round(ref.dimensions_cm.width * 1.15) }
      if (!a.materials?.length) p.material_family = [ref.materials[0]!.family]
      if (!a.price && !ref.price.price_on_request) { const v = convert(ref.price.amount, ref.price.currency, plan.cur); p.price_min = Math.round(v * 0.6); p.price_max = Math.round(v * 1.4) }
      plan.said.unshift(`like ${ref.title} (${ref.id}): same kind, width ±15%, ${ref.materials[0]!.family}, price ±40%`)
    }
    const h = hash(plan.params)
    const offset = a.cursor ? decodeCursor(a.cursor, h) : 0
    const r = await catalog.search({ ...plan.params, limit: a.limit + (a.similar_to ? 1 : 0), offset })
    const items = r.items.filter((it) => it.id !== a.similar_to).slice(0, a.limit)
    const total = r.total - (a.similar_to && r.items.some((it) => it.id === a.similar_to) ? 1 : 0)
    const next = offset + a.limit < total ? encodeCursor(offset + a.limit, h) : undefined
    const result: Record<string, unknown> = {
      summary: total === 0 ? 'Nothing fits every limit.' : `${total} piece${total === 1 ? '' : 's'} fit${total === 1 ? 's' : ''}; showing ${offset + 1}–${offset + items.length}.`,
      understood_as: plan.said,
      total,
      results: items.map((it) => row(it, plan.cur, plan.unit)),
      ...(next ? { next_cursor: next } : {}),
    }
    let extra: Piece[] = []
    if (total < 3 && !a.cursor) {
      const nm = await nearMisses(plan)
      result.near_misses = { note: 'These do NOT meet every limit. Ask before suggesting them.', relaxations: nm.relaxations, closest: nm.closest }
      extra = nm.pieces
    } else if (total > a.limit * 2 && !a.cursor) {
      const top = (f: Record<string, number>) => Object.entries(f).sort((x, y) => y[1] - x[1]).slice(0, 5).map(([k, n]) => `${k} (${n})`)
      result.narrow_by = { period: top(r.facets.period ?? {}), material: top(r.facets.material ?? {}), country: top(r.facets.country ?? {}) }
    }
    return { result, meta: { cards: items.map((it) => card(it, plan.cur)), near: extra.map((it) => card(it, plan.cur)), title: plan.said[0] ?? 'Search' } }
  },
})
// @end
