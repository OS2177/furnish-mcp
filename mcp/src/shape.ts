// @guide:shape
// Turning the catalogue's full records into what a model should read. A raw piece is about 1,000 tokens;
// a shaped row is about 60. Twelve raw results would eat 12,000 tokens of the user's context; shaped, 700.
// Images go into _meta, where the in-chat widget can see them and the model does not pay for them.
import type { Piece } from './catalog.ts'
import { IN } from './vocab.ts'

let FX: Record<string, number> = { USD: 1, EUR: 1.08, GBP: 1.27, DKK: 0.145, SEK: 0.095, JPY: 0.0067, AUD: 0.66, CAD: 0.73 }
export const setFx = (r: Record<string, number>) => { FX = r }
export const convert = (amount: number, from: string, to: string) => (amount * (FX[from] ?? 1)) / (FX[to] ?? 1)

const SYM: Record<string, string> = { USD: '$', EUR: '€', GBP: '£', JPY: '¥', AUD: 'A$', CAD: 'C$' }
export function money(amount: number, cur: string) {
  const n = Math.round(amount).toLocaleString('en-US')
  return SYM[cur] ? `${SYM[cur]}${n}` : `${n} ${cur}`
}
/** "€3,260 (≈ $3,520)" when the listing currency differs from the one the user works in. */
export function price(p: Piece, cur: string): string {
  if (p.price.price_on_request) return 'price on request'
  const own = money(p.price.amount, p.price.currency)
  return p.price.currency === cur ? own : `${own} (≈ ${money(convert(p.price.amount, p.price.currency, cur), cur)})`
}
export const priceIn = (p: Piece, cur: string) => (p.price.price_on_request ? null : Math.round(convert(p.price.amount, p.price.currency, cur)))

export function dims(p: Piece, unit: 'cm' | 'in' = 'cm') {
  const d = p.dimensions_cm
  const f = (v: number) => (unit === 'in' ? `${(v / IN).toFixed(1).replace(/\.0$/, '')}` : `${v}`)
  return `W ${f(d.width)} × D ${f(d.depth)} × H ${f(d.height)} ${unit}${d.extended_width ? ` (extends to ${f(d.extended_width)})` : ''}${d.seat_height ? `, seat ${f(d.seat_height)}` : ''}`
}
export function mainMaterial(p: Piece) {
  const m = p.materials[0]!
  const base = m.construction === 'veneer' ? `${m.name} veneer` : m.construction === 'solid' && m.family === 'wood' ? `solid ${m.name}` : m.name
  return `${base}${m.finish && m.finish !== 'natural' ? `, ${m.finish}` : ''}${p.materials.length > 1 ? ` + ${p.materials.slice(1).map((x) => x.name).join(', ')}` : ''}`
}
export function availability(p: Piece) {
  return p.availability === 'in_stock' ? (p.quantity > 1 ? `in stock (${p.quantity})` : 'in stock') : p.availability === 'made_to_order' ? `made to order, ${p.lead_time_weeks} weeks` : p.availability
}

/** The compact row every list-returning tool uses. Stable id first so the model can act on it. */
export function row(p: Piece, cur: string, unit: 'cm' | 'in' = 'cm') {
  return {
    id: p.id, title: p.title,
    maker: p.designer === 'Unknown maker' ? 'unknown maker' : p.designer,
    seller: `${p.seller.name}, ${p.seller.city}`,
    size: dims(p, unit), material: mainMaterial(p),
    period: p.period === 'contemporary' ? 'contemporary' : `${p.period} (${p.year})`,
    price: price(p, cur), availability: availability(p),
  }
}
export type Row = ReturnType<typeof row>

/** What the widget needs and the model does not: pictures and raw numbers for sorting and totals. */
export const card = (p: Piece, cur: string) => ({ id: p.id, title: p.title, image: p.images.find((i) => i.view === 'front')?.url, room_image: p.images.find((i) => i.view === 'room')?.url, price_value: priceIn(p, cur), currency: cur, size: dims(p), material: mainMaterial(p), seller: `${p.seller.name}, ${p.seller.city}`, availability: availability(p) })
// @end
