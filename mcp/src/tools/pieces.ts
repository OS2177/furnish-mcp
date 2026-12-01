// @guide:pieces
// get_pieces gives full specs and image links for pieces the model already has ids for.
// compare_pieces lines several pieces up and states the differences, so the model can explain a choice.
import { z } from 'zod'
import { catalog, type Piece } from '../catalog.ts'
import * as V from '../vocab.ts'
import { row, card, dims, priceIn, money, mainMaterial, availability } from '../shape.ts'
import { defineTool, ToolError } from './types.ts'

async function load(ids: string[]): Promise<Piece[]> {
  const found = await catalog.many([...new Set(ids)])
  const missing = ids.filter((id) => !found.some((p) => p.id === id))
  if (missing.length) throw new ToolError(`No piece with id ${missing.join(', ')}. Ids look like pc_0123 and come from search results.`)
  return ids.map((id) => found.find((p) => p.id === id)!)
}

export const getPieces = defineTool({
  name: 'get_pieces',
  title: 'Get piece details',
  scope: 'catalog:read',
  widget: 'pieces',
  annotations: { readOnlyHint: true },
  description: 'Full details for up to 6 pieces by id: every dimension in cm and inches, all materials and finishes, condition, lead time, where it ships from and to, the seller, a description, and high-resolution image links (front, material close-up, in a room) for mood boards or room visuals. Use after search_pieces when the user wants to know more or needs pictures.',
  input: z.object({
    ids: z.array(z.string()).min(1).max(6).describe('Piece ids from earlier results, e.g. ["pc_0012"].'),
    currency: z.string().default('USD'),
  }),
  async run(a) {
    const cur = V.currency(a.currency)
    const list = await load(a.ids)
    return {
      result: {
        pieces: list.map((p) => ({
          ...row(p, cur),
          size_in: dims(p, 'in'),
          materials: p.materials.map((m) => [m.construction === 'veneer' ? `${m.name} veneer` : m.name, m.finish, m.construction === 'detail' ? 'detail' : null].filter(Boolean).join(', ')),
          styles: p.styles, condition: p.condition, weight_kg: p.weight_kg,
          ships_from: `${p.seller.city}, ${p.seller.country}`, ships_to: p.seller.ships_to, seller_type: p.seller.kind, seller_verified: p.seller.verified,
          description: p.description,
          images: Object.fromEntries(p.images.map((i) => [i.view, i.url])),
          image_size: '2400 px wide, vector (sharp at any size)',
        })),
      },
      meta: { cards: list.map((p) => card(p, cur)), title: list.length === 1 ? list[0]!.title : `${list.length} pieces` },
    }
  },
})

export const comparePieces = defineTool({
  name: 'compare_pieces',
  title: 'Compare pieces',
  scope: 'catalog:read',
  widget: 'pieces',
  annotations: { readOnlyHint: true },
  description: 'Put 2 to 6 pieces side by side in one currency and unit, and say plainly how they differ: cheapest, smallest, soonest available, solid wood versus veneer, vintage versus new. Use when the user is choosing between options or asks which fits better. Pass the space available to check fit.',
  input: z.object({
    ids: z.array(z.string()).min(2).max(6),
    currency: z.string().default('USD'),
    units: z.enum(['cm', 'in']).default('cm'),
    space: z.object({ width: z.number().positive().optional(), depth: z.number().positive().optional(), height: z.number().positive().optional() }).optional().describe('The space the piece must fit, in the same units, e.g. the wall width between two windows.'),
  }),
  async run(a) {
    const cur = V.currency(a.currency)
    const list = await load(a.ids)
    const by = <T>(f: (p: Piece) => T | null, pickMin = true) => {
      const vals = list.map((p) => ({ p, v: f(p) })).filter((x) => x.v !== null) as { p: Piece; v: T }[]
      if (!vals.length) return null
      return vals.reduce((m, x) => ((pickMin ? x.v < m.v : x.v > m.v) ? x : m)).p
    }
    const cheapest = by((p) => priceIn(p, cur))
    const narrowest = by((p) => p.dimensions_cm.width)
    const soonest = by((p) => (p.availability === 'in_stock' ? 0 : p.lead_time_weeks ?? 99))
    const diffs: string[] = []
    if (cheapest) { const prices = list.map((p) => priceIn(p, cur)).filter((x): x is number => x !== null); diffs.push(`${cheapest.title} is cheapest at ${money(Math.min(...prices), cur)}; the spread is ${money(Math.max(...prices) - Math.min(...prices), cur)}.`) }
    if (narrowest) diffs.push(`${narrowest.title} is narrowest at ${dims(narrowest, a.units).split(' × ')[0]!.replace('W ', '')}${a.units === 'cm' ? ' cm' : ' in'}.`)
    if (soonest) diffs.push(soonest.availability === 'in_stock' ? `${list.filter((p) => p.availability === 'in_stock').map((p) => p.title).join(', ')} can ship now.` : `${soonest.title} is soonest: ${availability(soonest)}.`)
    const cons = new Set(list.map((p) => p.materials[0]!.construction))
    if (cons.has('solid') && cons.has('veneer')) diffs.push(`Solid: ${list.filter((p) => p.materials[0]!.construction === 'solid').map((p) => p.title).join(', ')}. Veneer: ${list.filter((p) => p.materials[0]!.construction === 'veneer').map((p) => p.title).join(', ')}.`)
    const eras = new Set(list.map((p) => p.period === 'contemporary'))
    if (eras.size > 1) diffs.push(`Vintage: ${list.filter((p) => p.period !== 'contemporary').map((p) => `${p.title} (${p.year}, ${p.condition})`).join(', ')}.`)
    const toU = (cm: number) => (a.units === 'in' ? cm / V.IN : cm)
    const fit = a.space ? list.map((p) => {
      const over = (['width', 'depth', 'height'] as const).filter((k) => a.space![k] !== undefined && toU(p.dimensions_cm[k]) > a.space![k]!).map((k) => `${(toU(p.dimensions_cm[k]) - a.space![k]!).toFixed(1)} ${a.units} too ${k === 'width' ? 'wide' : k === 'depth' ? 'deep' : 'tall'}`)
      return { id: p.id, fits: over.length === 0, ...(over.length ? { problem: over.join(', ') } : { room_left: a.space!.width ? `${(a.space!.width - toU(p.dimensions_cm.width)).toFixed(1)} ${a.units} of width to spare` : undefined }) }
    }) : undefined
    return {
      result: {
        table: list.map((p) => ({ id: p.id, title: p.title, price: priceIn(p, cur) === null ? 'on request' : money(priceIn(p, cur)!, cur), size: dims(p, a.units), material: mainMaterial(p), period: p.period, condition: p.condition, availability: availability(p), from: `${p.seller.city}, ${p.seller.country}` })),
        differences: diffs,
        ...(fit ? { fit } : {}),
      },
      meta: { cards: list.map((p) => card(p, cur)), title: 'Compare' },
    }
  },
})
// @end
