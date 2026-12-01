// Drawn product images. Every piece gets three views drawn to its true proportions and material colours:
// front (the piece alone), detail (a close-up of the main material) and room (the piece against a wall).
// They are vector, so they stay sharp at any size: "high-res" without storing a single photo.
import type { Piece } from './types.ts'

const COLOR: Record<string, [string, string]> = {
  walnut: ['#6b4430', '#4e3021'], oak: ['#c89f6c', '#a88152'], teak: ['#9a6334', '#7a4b24'], rosewood: ['#5a2a1f', '#3f1c14'], ash: ['#dcc7a1', '#bfa77e'],
  elm: ['#a9814f', '#8a663a'], cherry: ['#93452b', '#73331e'], beech: ['#d9b98c', '#bd9b6c'], travertine: ['#e4d6bf', '#cdbb9c'], marble: ['#ecebe7', '#c9c7c0'],
  steel: ['#3b3f45', '#24272b'], brass: ['#c49a3c', '#9c7624'], aluminium: ['#b9bec4', '#959ba2'], glass: ['#cfe3e6', '#a9c6ca'], lacquer: ['#2a2a2e', '#141416'],
  ceramic: ['#d8cfc2', '#b4a896'], rattan: ['#c9a56b', '#a7844b'], jute: ['#c4a77a', '#a28659'], paper: ['#f4efe6', '#ddd5c6'], leather: ['#8a4b26', '#673519'],
  boucle: ['#ece6da', '#d2cab9'], wool: ['#b9a58c', '#998669'], velvet: ['#5f6b45', '#46512f'], linen: ['#d6ccb8', '#b8ad96'], mohair: ['#c9c1a6', '#aaa185'], silk: ['#efe8da', '#d6cdb9'],
}
const FINISH_TINT: Record<string, string> = { smoked: '#2b1d15', ebonised: '#1a1612', fumed: '#5b3d24', 'black stained': '#1d1d1d', 'white oiled': '#e9dfcf', cognac: '#9a5a2c', black: '#1c1c1c', tan: '#b07a45', oxblood: '#5c1f1f', ivory: '#f2ede3', oat: '#ddd0b8', charcoal: '#4a4a4a', rust: '#a4502d', moss: '#6e7448', grey: '#8f8f8f', olive: '#6a6b3a', navy: '#24324f', blush: '#d9a9a0', sand: '#d8c8a6', sage: '#a7b39a', smokedglass: '#7c8a8c' }

function colours(p: Piece): [string, string, string] {
  const m = p.materials[0]!
  let [a, b] = COLOR[m.name] ?? ['#9a8f80', '#7d7365']
  const t = m.finish ? FINISH_TINT[m.finish] : undefined
  if (t) { a = t; b = shade(t, -0.25) }
  const accent = p.materials[1] ? (COLOR[p.materials[1].name]?.[0] ?? '#b08d4a') : '#2b2b2b'
  return [a, b, accent]
}
function shade(hex: string, k: number) {
  const n = parseInt(hex.slice(1), 16)
  const f = (c: number) => Math.max(0, Math.min(255, Math.round(c + (k < 0 ? c * k : (255 - c) * k))))
  return '#' + [f(n >> 16), f((n >> 8) & 255), f(n & 255)].map((c) => c.toString(16).padStart(2, '0')).join('')
}

// draws the piece inside a box of w×h pixels whose bottom edge is the floor
function drawPiece(p: Piece, w: number, h: number): string {
  const [c, dark, acc] = colours(p)
  const r = (x: number, y: number, ww: number, hh: number, fill: string, rx = 0) => `<rect x="${x.toFixed(1)}" y="${y.toFixed(1)}" width="${Math.max(0, ww).toFixed(1)}" height="${Math.max(0, hh).toFixed(1)}" rx="${rx}" fill="${fill}"/>`
  const leg = (x: number, top: number, lh: number, lw = Math.max(3, w * 0.02)) => r(x, top, lw, lh, acc === '#2b2b2b' ? dark : acc)
  switch (p.category) {
    case 'sideboard': case 'media_console': case 'cabinet': case 'nightstand': {
      const lh = h * (p.category === 'cabinet' ? 0.08 : 0.16), bh = h - lh
      const doors = p.category === 'nightstand' ? 1 : Math.max(2, Math.round(p.dimensions_cm.width / 45))
      let s = r(0, 0, w, bh, c, 2) + r(0, bh - 3, w, 3, dark)
      for (let i = 1; i < doors; i++) s += r((w / doors) * i - 1, 6, 2, bh - 12, dark)
      for (let i = 0; i < doors; i++) s += r((w / doors) * (i + 0.5) - w * 0.012, bh * 0.42, w * 0.024, bh * 0.12, acc, 2)
      if (p.category === 'cabinet' && p.materials.some((m) => m.name === 'glass')) for (let i = 0; i < doors; i++) s += r((w / doors) * i + 8, 10, w / doors - 16, bh * 0.55, '#cfe3e6aa', 2)
      return s + leg(w * 0.06, bh, lh) + leg(w * 0.92, bh, lh)
    }
    case 'dining_table': case 'desk': case 'coffee_table': case 'side_table': case 'bench': {
      const th = Math.max(6, h * (p.category === 'coffee_table' ? 0.22 : 0.07))
      const stone = p.materials[0]!.family === 'stone'
      if (stone && p.category !== 'dining_table') return r(0, 0, w, th, c, 3) + r(w * 0.3, th, w * 0.4, h - th, dark)
      let s = r(0, 0, w, th, c, 3)
      if (p.category === 'desk') s += r(w * 0.62, th, w * 0.34, h * 0.28, shade(c, -0.1), 2)
      return s + leg(w * 0.05, th, h - th) + leg(w * 0.93, th, h - th)
    }
    case 'dining_chair': case 'stool': case 'lounge_chair': case 'sofa': {
      const seat = h * (p.category === 'stool' ? 0.12 : 0.18), sy = h * (p.category === 'stool' ? 0 : 0.5)
      const soft = ['textile', 'leather'].includes(p.materials[0]!.family) || p.category === 'sofa'
      let s = ''
      if (p.category !== 'stool') s += r(p.category === 'sofa' ? 0 : w * 0.1, 0, p.category === 'sofa' ? w : w * 0.8, sy + 4, soft ? shade(c, -0.06) : c, soft ? 18 : 3)
      if (p.category === 'sofa' || p.category === 'lounge_chair') s += r(0, sy - h * 0.12, w * 0.12, h * 0.42, shade(c, -0.12), 14) + r(w * 0.88, sy - h * 0.12, w * 0.12, h * 0.42, shade(c, -0.12), 14)
      s += r(0, sy, w, seat, c, soft ? 14 : 3)
      const lt = sy + seat
      return s + leg(w * 0.08, lt, h - lt) + leg(w * 0.88, lt, h - lt)
    }
    case 'bookcase': {
      const shelves = Math.max(3, Math.round(p.dimensions_cm.height / 38))
      let s = r(0, 0, 5, h, c) + r(w - 5, 0, 5, h, c)
      for (let i = 0; i <= shelves; i++) s += r(0, (h - 5) * (i / shelves), w, 5, c)
      for (let i = 0; i < shelves; i++) { let x = 10; const y = (h - 5) * (i / shelves) + 5, sh = (h - 5) / shelves - 5; while (x < w - 30) { const bw = 6 + (x * 7) % 11; s += r(x, y + sh * 0.25, bw, sh * 0.75, ['#7a5c45', '#405060', '#a9967a', '#6d3b30', '#c8b48f'][x % 5]!); x += bw + 2 + (x % 13 === 0 ? 30 : 0) } }
      return s
    }
    case 'bed': return r(0, h * 0.55, w, h * 0.3, c, 6) + r(w * 0.02, h * 0.42, w * 0.96, h * 0.16, '#eee8dd', 10) + r(0, 0, w * 0.05, h, dark, 3) + leg(w * 0.08, h * 0.85, h * 0.15) + leg(w * 0.9, h * 0.85, h * 0.15)
    case 'floor_lamp': case 'table_lamp': {
      const shadeH = h * (p.category === 'floor_lamp' ? 0.2 : 0.42)
      return `<path d="M${w * 0.15} ${shadeH} L${w * 0.85} ${shadeH} L${w * 0.7} 0 L${w * 0.3} 0 Z" fill="${p.category === 'table_lamp' && p.materials[0]!.family !== 'paper' ? '#efe7d6' : c}"/>` + r(w * 0.47, shadeH, w * 0.06, h - shadeH - 6, p.category === 'table_lamp' ? c : acc) + r(w * 0.3, h - 6, w * 0.4, 6, dark, 3)
    }
    case 'pendant': return r(w * 0.495, -h * 2, 2, h * 2.2, '#555') + `<ellipse cx="${w / 2}" cy="${h * 0.55}" rx="${w / 2}" ry="${h * 0.45}" fill="${c}"/>` + `<ellipse cx="${w / 2}" cy="${h * 0.9}" rx="${w * 0.2}" ry="${h * 0.06}" fill="#fff6d8"/>`
    case 'mirror': return `<rect x="0" y="0" width="${w}" height="${h}" rx="${w * 0.48}" fill="${c}"/><rect x="${w * 0.06}" y="${w * 0.06}" width="${w * 0.88}" height="${h - w * 0.12}" rx="${w * 0.44}" fill="#d9e4e6"/>`
    case 'rug': return r(0, h - 10, w, 10, c, 3)
    default: return r(0, 0, w, h, c, 4)
  }
}

const frame = (w: number, h: number, body: string) => `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${w} ${h}" width="${w}" height="${h}">${body}</svg>`

export function svg(p: Piece, view: string): string | null {
  const d = p.dimensions_cm
  const [c, dark] = colours(p)
  if (view === 'detail') {
    let lines = ''
    const wood = p.materials[0]!.family === 'wood'
    for (let i = 0; i < 26; i++) { const y = i * 70 + ((i * 37) % 40); lines += wood ? `<path d="M0 ${y} C 600 ${y + 40 - (i % 3) * 30}, 1400 ${y - 50 + (i % 4) * 20}, 2400 ${y + 10}" stroke="${dark}" stroke-opacity="${0.18 + (i % 5) * 0.06}" stroke-width="${3 + (i % 4) * 3}" fill="none"/>` : `<circle cx="${(i * 389) % 2400}" cy="${(i * 211) % 1800}" r="${60 + (i % 7) * 40}" fill="${dark}" fill-opacity="0.12"/>` }
    return frame(2400, 1800, `<rect width="2400" height="1800" fill="${c}"/>${lines}<rect x="80" y="1600" width="900" height="120" rx="20" fill="#0008"/><text x="120" y="1680" font-family="Helvetica, Arial, sans-serif" font-size="56" fill="#fff">${esc(p.materials[0]!.name)}${p.materials[0]!.finish ? ' · ' + esc(p.materials[0]!.finish) : ''}</text>`)
  }
  if (view !== 'front' && view !== 'room') return null
  const W = view === 'room' ? 2400 : 2400, H = view === 'room' ? 1600 : 1800
  // scale so the largest of width/height fills about 70% of the frame, then keep true proportions
  const scale = Math.min((W * 0.7) / Math.max(d.width, 1), (H * (view === 'room' ? 0.55 : 0.7)) / Math.max(p.category === 'rug' ? 20 : d.height, 1))
  const pw = d.width * scale, ph = (p.category === 'rug' ? 20 : d.height) * scale
  const floor = view === 'room' ? H * 0.82 : H * 0.86
  const x = (W - pw) / 2, y = p.category === 'pendant' ? H * 0.18 : floor - ph
  const bg = view === 'room'
    ? `<rect width="${W}" height="${floor}" fill="#efe9df"/><rect y="${floor}" width="${W}" height="${H - floor}" fill="#c9b79c"/><rect x="${W * 0.08}" y="${H * 0.12}" width="${W * 0.22}" height="${H * 0.3}" fill="#e2dccf" stroke="#d3cbbb" stroke-width="6"/>${p.category === 'rug' ? '' : `<rect x="${(W - pw * 1.5) / 2}" y="${floor + 10}" width="${pw * 1.5}" height="${(H - floor) * 0.5}" fill="#b9a586" rx="6"/>`}`
    : `<rect width="${W}" height="${H}" fill="#f3f1ec"/><ellipse cx="${W / 2}" cy="${floor + 6}" rx="${pw * 0.6}" ry="18" fill="#0000001a"/>`
  const rugTop = view === 'room' && p.category === 'rug' ? `<path d="M${W / 2 - pw / 2} ${H - 30} L${W / 2 + pw / 2} ${H - 30} L${W / 2 + pw * 0.35} ${floor + 20} L${W / 2 - pw * 0.35} ${floor + 20} Z" fill="${c}"/>` : ''
  const label = `<text x="${W - 60}" y="${H - 50}" text-anchor="end" font-family="Helvetica, Arial, sans-serif" font-size="40" fill="#00000066">${esc(p.title)} · ${d.width} × ${d.depth} × ${d.height} cm</text>`
  return frame(W, H, `${bg}${rugTop}<g transform="translate(${x.toFixed(1)} ${y.toFixed(1)})">${drawPiece(p, pw, ph)}</g>${label}`)
}
const esc = (s: string) => s.replace(/[&<>"]/g, (ch) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[ch]!)
