// @guide:shortlist
// shortlist_for_room turns a client brief into a short list per slot, inside one budget.
// It is the designer's first job of the day, so it gets its own tool instead of six separate searches
// the model would have to plan, run and add up itself. It also serves homeowners: when they share a photo,
// the model describes what it sees into photo_notes, style and materials, and the same logic runs.
import { z } from 'zod'
import { catalog, type Piece } from '../catalog.ts'
import * as V from '../vocab.ts'
import { row, card, priceIn, money } from '../shape.ts'
import { defineTool, ToolError } from './types.ts'

// what a room usually needs, and roughly what share of the budget each slot takes
const ROOMS: Record<string, [string, number][]> = {
  living: [['sofa', 0.3], ['lounge_chair', 0.16], ['coffee_table', 0.1], ['rug', 0.12], ['side_table', 0.05], ['sideboard', 0.15], ['floor_lamp', 0.06], ['pendant', 0.06]],
  dining: [['dining_table', 0.38], ['dining_chair', 0.3], ['sideboard', 0.17], ['pendant', 0.1], ['rug', 0.05]],
  bedroom: [['bed', 0.4], ['nightstand', 0.14], ['rug', 0.14], ['table_lamp', 0.08], ['cabinet', 0.16], ['mirror', 0.08]],
  study: [['desk', 0.35], ['lounge_chair', 0.2], ['bookcase', 0.25], ['table_lamp', 0.08], ['rug', 0.12]],
  entry: [['bench', 0.35], ['mirror', 0.25], ['side_table', 0.15], ['pendant', 0.25]],
}
const ROOM_WORDS: Record<string, string> = { living: 'living', 'living room': 'living', lounge: 'living', salon: 'living', 'sitting room': 'living', dining: 'dining', 'dining room': 'dining', bedroom: 'bedroom', bed: 'bedroom', study: 'study', office: 'study', 'home office': 'study', library: 'study', entry: 'entry', hallway: 'entry', hall: 'entry', foyer: 'entry' }

export const shortlistForRoom = defineTool({
  name: 'shortlist_for_room',
  title: 'Shortlist for a room',
  scope: 'catalog:read',
  widget: 'pieces',
  annotations: { readOnlyHint: true },
  description: [
    'Turn a client brief into a shortlist for a whole room: a few options per slot (sofa, rug, lighting and so on), each within its share of one budget, plus one suggested set that fits the total.',
    'Use it when the user describes a room, a style and a budget rather than one specific piece.',
    'If the user shares a photo of the room, describe what you see in photo_notes and fill style, materials and room_size from it.',
    'Sizes are checked against room_size when given (a sofa no wider than two thirds of the shorter wall, a rug that leaves a border).',
    'For one specific piece use search_pieces. To save picks, use update_project.',
  ].join(' '),
  input: z.object({
    room: z.string().describe('living room, dining room, bedroom, study or entry.'),
    budget: z.number().positive().describe('Total budget for the room.'),
    currency: z.string().default('USD'),
    style: z.array(z.string()).optional().describe(`Style words from the brief: ${V.STYLES.join(', ')}.`),
    materials: z.array(z.string()).optional().describe('Materials the client likes, e.g. ["walnut", "travertine", "boucle"]. Preferred, not required.'),
    avoid: z.array(z.string()).optional().describe('Materials to leave out, e.g. ["glass", "leather"].'),
    period: z.array(z.string()).optional().describe('e.g. ["mid-century"] or ["contemporary"]. Preferred, not required.'),
    room_size: z.object({ width: z.number().positive(), length: z.number().positive(), units: z.enum(['cm', 'in', 'm']).default('m') }).optional().describe('Floor size, used to keep pieces in proportion.'),
    slots: z.array(z.string()).optional().describe('Override which pieces are needed, e.g. ["sofa", "rug", "floor lamp"]. Defaults depend on the room.'),
    have: z.array(z.string()).optional().describe('Pieces the client already owns and keeps, e.g. ["sofa"]. They are skipped.'),
    per_slot: z.number().int().min(1).max(4).default(2).describe("Options per slot. 2 keeps the answer small; up to 4."),
    photo_notes: z.string().optional().describe('What the room photo shows: light, floor, wall colour, existing pieces.'),
  }),
  async run(a) {
    const cur = V.currency(a.currency)
    const roomKey = ROOM_WORDS[a.room.toLowerCase().trim()]
    if (!roomKey) throw new ToolError(`Room "${a.room}" is not one this tool plans for.`, { rooms: ['living room', 'dining room', 'bedroom', 'study', 'entry'], tip: 'Pick the nearest, or pass slots yourself.' })
    let plan = ROOMS[roomKey]!
    if (a.slots?.length) {
      const ids = a.slots.map((s) => { const c = V.category(s); if (!c.id) throw new ToolError(`"${s}" is not a category.`, { categories: Object.keys(V.CATEGORIES) }); return c.id })
      const known = new Map(plan)
      const weight = ids.map((id) => known.get(id) ?? 0.15)
      const sum = weight.reduce((x, y) => x + y, 0)
      plan = ids.map((id, i) => [id, weight[i]! / sum])
    }
    if (a.have?.length) {
      const drop = new Set(a.have.map((h) => V.category(h).id).filter(Boolean))
      const kept = plan.filter(([c]) => !drop.has(c)); const sum = kept.reduce((x, [, w]) => x + w, 0) || 1
      plan = kept.map(([c, w]) => [c, w / sum])
    }
    const wanted = (a.materials ?? []).map(V.material).filter((m) => m.material || m.family)
    const avoid = new Set((a.avoid ?? []).map((w) => V.material(w).material).filter(Boolean) as string[])
    const periods = V.periods(a.period).ids
    const styles = (a.style ?? []).map((s) => s.toLowerCase()).filter((s) => V.STYLES.includes(s))
    // room size → maximum widths, in cm
    let fitNote: string | undefined
    const maxW: Record<string, number> = {}
    if (a.room_size) {
      const k = a.room_size.units === 'm' ? 100 : a.room_size.units === 'in' ? V.IN : 1
      const short = Math.min(a.room_size.width, a.room_size.length) * k, long = Math.max(a.room_size.width, a.room_size.length) * k
      Object.assign(maxW, { sofa: short * 0.66, rug: long - 60, dining_table: long - 180, sideboard: long * 0.5, bookcase: long * 0.6, desk: short * 0.6, bed: short - 120, media_console: long * 0.5, bench: short * 0.5 })
      fitNote = `Room ${Math.round(short)} × ${Math.round(long)} cm: sofa ≤ ${Math.round(maxW.sofa!)} cm, rug ≤ ${Math.round(maxW.rug!)} cm wide.`
    }
    const score = (p: Piece) => {
      let s = 0
      for (const w of wanted) if (p.materials.some((m) => (w.material ? m.name === w.material : m.family === w.family))) s += p.materials[0]!.name === w.material || p.materials[0]!.family === w.family ? 3 : 1.5
      if (periods.includes(p.period)) s += 2
      s += p.styles.filter((x) => styles.includes(x)).length * 2
      if (p.availability === 'in_stock') s += 0.5
      return s
    }
    const slots = await Promise.all(plan.map(async ([cat, share]) => {
      const cap = a.budget * share * 1.35 // a slot may run a little over its share; the suggested set balances it
      const r = await catalog.search({ category: cat, currency: cur, price_max: Math.round(cap), width_max: maxW[cat] ? Math.round(maxW[cat]!) : undefined, availability: ['in_stock', 'made_to_order'], limit: 100 })
      const pool = r.items.filter((p) => !p.materials.some((m) => avoid.has(m.name)) && !p.price.price_on_request)
      pool.sort((x, y) => score(y) - score(x) || (priceIn(x, cur)! - priceIn(y, cur)!))
      return { cat, share, picks: pool.slice(0, a.per_slot), pool: pool.slice(0, 12) }
    }))
    // suggested set: best match per slot, then trade down where the total runs over budget
    const chosen = slots.map((s) => s.pool[0] ?? null)
    const total = () => chosen.reduce((t, p) => t + (p ? priceIn(p, cur)! : 0), 0)
    for (let guard = 0; total() > a.budget && guard < 40; guard++) {
      let best = -1, saving = 0
      slots.forEach((s, i) => { const now = chosen[i]; if (!now) return; const cheaper = s.pool.filter((p) => priceIn(p, cur)! < priceIn(now, cur)!).sort((x, y) => score(y) - score(x))[0]; if (cheaper && priceIn(now, cur)! - priceIn(cheaper, cur)! > saving) { saving = priceIn(now, cur)! - priceIn(cheaper, cur)!; best = i } })
      if (best < 0) break
      const now = chosen[best]!
      chosen[best] = slots[best]!.pool.filter((p) => priceIn(p, cur)! < priceIn(now, cur)!).sort((x, y) => score(y) - score(x))[0]!
    }
    const empty = slots.filter((s) => !s.picks.length).map((s) => s.cat.replace('_', ' '))
    const all = new Map<string, Piece>(); slots.forEach((s) => s.picks.forEach((p) => all.set(p.id, p))); chosen.forEach((p) => p && all.set(p.id, p))
    return {
      result: {
        brief: { room: roomKey, budget: money(a.budget, cur), style: styles, materials: a.materials ?? [], period: periods, ...(a.photo_notes ? { from_photo: a.photo_notes } : {}), ...(fitNote ? { fit: fitNote } : {}) },
        slots: slots.map((s) => ({ slot: s.cat.replace('_', ' '), share_of_budget: money(a.budget * s.share, cur), options: s.picks.map((p) => row(p, cur)) })),
        suggested_set: { pieces: chosen.filter(Boolean).map((p) => ({ id: p!.id, slot: p!.category.replace('_', ' '), title: p!.title, price: money(priceIn(p!, cur)!, cur) })), total: money(total(), cur), left: money(a.budget - total(), cur), within_budget: total() <= a.budget },
        ...(empty.length ? { gaps: `Nothing suitable for: ${empty.join(', ')}. Try a bigger share of budget, fewer limits, or search_pieces for that slot.` } : {}),
        next: 'Save picks with update_project (one call can add the whole set to a room).',
      },
      meta: { cards: [...all.values()].map((p) => card(p, cur)), set: chosen.filter(Boolean).map((p) => p!.id), title: `${roomKey[0]!.toUpperCase() + roomKey.slice(1)} shortlist` },
    }
  },
})
// @end
