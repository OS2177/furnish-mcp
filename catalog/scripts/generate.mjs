// Generates the mock catalogue: sellers (galleries, studios, makers, dealers) and pieces.
// Deterministic: the same seed always gives the same catalogue, so ids are stable across deploys.
// Every name here is invented. Run: node scripts/generate.mjs
import { writeFileSync } from 'node:fs'

let s = 20261201
const rnd = () => { s = (s * 1664525 + 1013904223) % 4294967296; return s / 4294967296 }
const pick = (a) => a[Math.floor(rnd() * a.length)]
const int = (a, b) => Math.floor(a + rnd() * (b - a + 1))
const round = (n, step) => Math.round(n / step) * step
const some = (a, n) => { const c = [...a]; const out = []; while (out.length < n && c.length) out.push(c.splice(Math.floor(rnd() * c.length), 1)[0]); return out }

// fixed exchange rates to USD, so prices compare across currencies
const CITIES = [
  ['Brussels', 'BE', 'EUR'], ['Antwerp', 'BE', 'EUR'], ['Ghent', 'BE', 'EUR'], ['Paris', 'FR', 'EUR'], ['Lyon', 'FR', 'EUR'],
  ['Copenhagen', 'DK', 'DKK'], ['Stockholm', 'SE', 'SEK'], ['Milan', 'IT', 'EUR'], ['London', 'GB', 'GBP'], ['Amsterdam', 'NL', 'EUR'],
  ['Berlin', 'DE', 'EUR'], ['Lisbon', 'PT', 'EUR'], ['Barcelona', 'ES', 'EUR'], ['New York', 'US', 'USD'], ['Los Angeles', 'US', 'USD'],
  ['Chicago', 'US', 'USD'], ['Hudson', 'US', 'USD'], ['Mexico City', 'MX', 'USD'], ['Tokyo', 'JP', 'JPY'], ['Melbourne', 'AU', 'AUD'], ['Toronto', 'CA', 'CAD'],
]
const FX = { USD: 1, EUR: 1.08, GBP: 1.27, DKK: 0.145, SEK: 0.095, JPY: 0.0067, AUD: 0.66, CAD: 0.73 }
const STEP = { USD: 10, EUR: 10, GBP: 10, DKK: 100, SEK: 100, JPY: 1000, AUD: 10, CAD: 10 }

const A = ['Atelier', 'Maison', 'Studio', 'Galerie', 'Workshop', 'House of', 'Casa', 'Kollektiv', 'Rooms', 'Objects']
const N = ['Halde', 'Verner', 'Osk', 'Mirelle', 'Tamsin', 'Arvo', 'Lune', 'Brisk', 'Corvo', 'Sable', 'Ilse', 'Odalys', 'Fenn', 'Marlow', 'Quill', 'Rennet', 'Sol', 'Teodor', 'Umber', 'Vale', 'Wren', 'Yoren', 'Zinnia', 'Bram', 'Calder', 'Dune', 'Esk', 'Faro', 'Gael', 'Hollis', 'Inka', 'Jarrah', 'Kiln', 'Linde', 'Moro', 'Nyx', 'Orrin', 'Pell', 'Rook', 'Saga']
const KINDS = ['gallery', 'gallery', 'studio', 'maker', 'dealer']
const sellers = []
const usedNames = new Set()
for (let i = 0; i < 64; i++) {
  const [city, country, currency] = CITIES[i % CITIES.length]
  const kind = pick(KINDS)
  let name
  do { name = kind === 'maker' ? `${pick(N)} ${pick(['Woodworks', 'Joinery', 'Furniture', 'Ceramics', 'Lighting', 'Metalworks'])}` : `${pick(A)} ${pick(N)}` } while (usedNames.has(name))
  usedNames.add(name)
  sellers.push({ id: `sel_${String(i + 1).padStart(3, '0')}`, name, kind, city, country, currency, ships_to: country === 'US' || country === 'CA' || country === 'MX' ? pick([['north_america'], ['north_america', 'europe'], ['worldwide']]) : country === 'JP' || country === 'AU' ? pick([['asia_pacific'], ['worldwide']]) : pick([['europe'], ['europe', 'uk'], ['worldwide'], ['europe', 'north_america']]), verified: rnd() > 0.15 })
}

const DESIGNERS = ['Ines Varga', 'Tomas Lindqvist', 'Hiroko Sato', 'Pieter Wauters', 'Léa Moreau', 'Anders Holm', 'Giulia Ferro', 'Ruth Okafor', 'Matteo Rinaldi', 'Ellis Grant', 'Saskia de Wit', 'Noor Haddad', 'Felix Brandt', 'Yuki Tanaka', 'Clara Esposito', 'Oskar Nyberg', 'Margot Leclerc', 'Daniel Reyes', 'Ana Sousa', 'Kaito Mori', 'Studio Fennick', 'Bureau Lantern', 'Collective Ash', 'Unknown maker']

// [category, synonyms, w, d, h ranges cm, usd price range, materials, styles]
const CATS = [
  ['sideboard', ['credenza', 'buffet', 'sideboard cabinet'], [120, 240], [38, 56], [60, 90], [900, 9500], ['walnut', 'oak', 'teak', 'rosewood', 'ash', 'elm', 'cherry', 'steel', 'travertine', 'lacquer']],
  ['media_console', ['tv stand', 'media cabinet', 'low console'], [120, 220], [35, 50], [40, 60], [600, 5200], ['walnut', 'oak', 'teak', 'ash', 'steel', 'lacquer']],
  ['dining_table', ['dining table', 'kitchen table'], [140, 300], [80, 110], [72, 76], [1200, 14000], ['walnut', 'oak', 'ash', 'elm', 'travertine', 'marble', 'steel', 'glass']],
  ['coffee_table', ['cocktail table', 'low table'], [70, 160], [50, 100], [28, 45], [400, 7500], ['travertine', 'marble', 'walnut', 'oak', 'glass', 'steel', 'brass', 'teak']],
  ['side_table', ['end table', 'occasional table'], [35, 60], [35, 60], [40, 65], [200, 3200], ['travertine', 'marble', 'walnut', 'oak', 'steel', 'brass', 'ceramic', 'rattan']],
  ['desk', ['writing desk', 'work table'], [100, 180], [55, 80], [72, 76], [700, 8800], ['walnut', 'oak', 'teak', 'steel', 'ash']],
  ['dining_chair', ['side chair', 'chair'], [42, 55], [45, 56], [74, 86], [180, 2400], ['walnut', 'oak', 'beech', 'ash', 'steel', 'rattan', 'leather']],
  ['lounge_chair', ['easy chair', 'armchair', 'club chair'], [65, 95], [70, 95], [65, 100], [900, 12000], ['leather', 'boucle', 'wool', 'velvet', 'linen', 'walnut', 'oak', 'rattan', 'steel']],
  ['sofa', ['couch', 'settee'], [160, 320], [80, 110], [65, 90], [1800, 18000], ['boucle', 'linen', 'velvet', 'leather', 'wool', 'mohair']],
  ['bench', ['entry bench'], [100, 200], [35, 45], [42, 48], [400, 4200], ['oak', 'walnut', 'elm', 'travertine', 'steel']],
  ['stool', ['bar stool', 'counter stool'], [35, 48], [35, 48], [45, 78], [150, 1800], ['oak', 'walnut', 'steel', 'ceramic', 'leather']],
  ['bookcase', ['shelving', 'shelf', 'bookshelf', 'wall unit'], [80, 260], [30, 42], [90, 220], [700, 9000], ['walnut', 'oak', 'teak', 'steel', 'ash']],
  ['bed', ['bed frame', 'platform bed'], [150, 210], [200, 225], [30, 110], [1400, 9000], ['walnut', 'oak', 'linen', 'boucle', 'velvet']],
  ['nightstand', ['bedside table'], [40, 60], [32, 45], [42, 60], [250, 2400], ['walnut', 'oak', 'travertine', 'lacquer', 'teak']],
  ['cabinet', ['armoire', 'cupboard', 'vitrine'], [70, 160], [40, 60], [120, 200], [1100, 11000], ['walnut', 'oak', 'teak', 'rosewood', 'cherry', 'lacquer', 'glass']],
  ['floor_lamp', ['standing lamp'], [25, 60], [25, 60], [140, 190], [250, 4500], ['brass', 'steel', 'paper', 'linen', 'aluminium', 'oak']],
  ['table_lamp', ['desk lamp', 'lamp'], [18, 45], [18, 45], [30, 70], [120, 2800], ['ceramic', 'brass', 'glass', 'paper', 'travertine', 'aluminium']],
  ['pendant', ['ceiling light', 'chandelier', 'pendant lamp'], [30, 120], [30, 120], [25, 90], [200, 7800], ['paper', 'brass', 'glass', 'aluminium', 'rattan', 'linen']],
  ['mirror', ['wall mirror', 'floor mirror'], [50, 120], [2, 6], [60, 190], [200, 3600], ['brass', 'walnut', 'oak', 'steel', 'glass']],
  ['rug', ['carpet', 'runner'], [140, 400], [70, 300], [1, 2], [400, 12000], ['wool', 'jute', 'silk', 'mohair']],
]
// how many of each, and how much weight to put on the sideboard example everyone will try first
const COUNT = { sideboard: 54, media_console: 22, dining_table: 34, coffee_table: 36, side_table: 30, desk: 22, dining_chair: 40, lounge_chair: 40, sofa: 30, bench: 16, stool: 18, bookcase: 20, bed: 16, nightstand: 18, cabinet: 22, floor_lamp: 20, table_lamp: 26, pendant: 22, mirror: 16, rug: 24 }

const FAMILY = { walnut: 'wood', oak: 'wood', teak: 'wood', rosewood: 'wood', ash: 'wood', elm: 'wood', cherry: 'wood', beech: 'wood', travertine: 'stone', marble: 'stone', steel: 'metal', brass: 'metal', aluminium: 'metal', glass: 'glass', lacquer: 'lacquer', ceramic: 'ceramic', rattan: 'natural fibre', jute: 'natural fibre', paper: 'paper', leather: 'leather', boucle: 'textile', wool: 'textile', velvet: 'textile', linen: 'textile', mohair: 'textile', silk: 'textile' }
const WOODS = new Set(['walnut', 'oak', 'teak', 'rosewood', 'ash', 'elm', 'cherry', 'beech'])
const FINISH = { walnut: ['oiled', 'natural', 'smoked'], oak: ['natural', 'white oiled', 'smoked', 'fumed', 'ebonised'], teak: ['oiled'], rosewood: ['polished'], ash: ['natural', 'black stained'], elm: ['oiled', 'natural'], cherry: ['natural'], beech: ['natural', 'lacquered'], travertine: ['honed', 'filled', 'unfilled'], marble: ['honed', 'polished'], steel: ['powder coated', 'brushed', 'chrome plated'], brass: ['patinated', 'polished'], aluminium: ['anodised', 'raw'], glass: ['clear', 'smoked'], lacquer: ['high gloss', 'satin'], ceramic: ['glazed', 'raw'], rattan: ['natural'], jute: ['natural'], paper: ['white'], leather: ['cognac', 'black', 'tan', 'oxblood'], boucle: ['ivory', 'oat', 'charcoal'], wool: ['ivory', 'rust', 'moss', 'grey'], velvet: ['olive', 'rust', 'navy', 'blush'], linen: ['natural', 'sand', 'charcoal'], mohair: ['sand', 'sage'], silk: ['ivory'] }
const SECOND = { wood: ['brass', 'steel', 'glass', 'leather', 'cane'], stone: ['steel', 'oak', 'brass'], metal: ['glass', 'oak', 'leather', 'marble'], textile: ['oak', 'walnut', 'steel', 'brass'], leather: ['steel', 'walnut', 'oak', 'chrome'], other: ['brass', 'oak', 'steel'] }

const PERIODS = [
  ['contemporary', 2016, 2026, 0.42], ['2000s', 2000, 2009, 0.04], ['1990s', 1990, 1999, 0.04], ['1980s', 1980, 1989, 0.07], ['1970s', 1970, 1979, 0.12],
  ['1960s', 1960, 1969, 0.13], ['1950s', 1950, 1959, 0.1], ['1930s', 1930, 1939, 0.05], ['early 20th century', 1900, 1929, 0.02], ['19th century', 1850, 1899, 0.01],
]
const pickPeriod = () => { let r = rnd(); for (const p of PERIODS) { if ((r -= p[3]) <= 0) return p } return PERIODS[0] }
const STYLE_BY_PERIOD = { contemporary: ['minimalist', 'japandi', 'organic', 'brutalist', 'scandinavian', 'wabi-sabi', 'contemporary'], '2000s': ['minimalist', 'contemporary'], '1990s': ['minimalist', 'postmodern'], '1980s': ['postmodern', 'memphis', 'italian modern'], '1970s': ['space age', 'italian modern', 'brutalist', 'organic'], '1960s': ['mid-century', 'scandinavian', 'italian modern'], '1950s': ['mid-century', 'scandinavian'], '1930s': ['art deco', 'bauhaus'], 'early 20th century': ['arts and crafts', 'art deco', 'bauhaus'], '19th century': ['antique', 'rustic'] }
const MODEL = ['Ondine', 'Halvar', 'Mesa', 'Linea', 'Forma', 'Arc', 'Sill', 'Tide', 'Kanto', 'Ridge', 'Aurel', 'Mira', 'Basalt', 'Lumen', 'Terrace', 'Cove', 'Strata', 'Fold', 'Veld', 'Orla', 'Ember', 'Nara', 'Pilar', 'Groove', 'Bastide', 'Sorrel', 'Quay', 'Lark', 'Odda', 'Rilke', 'Senna', 'Tilde', 'Umbra', 'Vesper', 'Willow', 'Yara', 'Aster', 'Bosk', 'Corin', 'Delft', 'Elio', 'Fjell', 'Gisla', 'Harbor', 'Isola', 'Jura', 'Kestrel', 'Loam']
const LABEL = { sideboard: 'Sideboard', media_console: 'Media Console', dining_table: 'Dining Table', coffee_table: 'Coffee Table', side_table: 'Side Table', desk: 'Desk', dining_chair: 'Dining Chair', lounge_chair: 'Lounge Chair', sofa: 'Sofa', bench: 'Bench', stool: 'Stool', bookcase: 'Bookcase', bed: 'Bed', nightstand: 'Nightstand', cabinet: 'Cabinet', floor_lamp: 'Floor Lamp', table_lamp: 'Table Lamp', pendant: 'Pendant', mirror: 'Mirror', rug: 'Rug' }
const CONDITION = ['excellent', 'very good', 'very good', 'good', 'restored']

const pieces = []
let n = 0
for (const [cat, syn, W, D, H, P, mats] of CATS) {
  for (let i = 0; i < COUNT[cat]; i++) {
    n++
    const seller = pick(sellers)
    const [period, y0, y1] = pickPeriod()
    const vintage = period !== 'contemporary'
    // the sideboard example: make walnut common so the classic query has real choices and near misses
    const material = cat === 'sideboard' && rnd() < 0.4 ? 'walnut' : pick(mats)
    const fam = FAMILY[material]
    const construction = WOODS.has(material) ? (rnd() < 0.55 ? 'solid' : 'veneer') : FAMILY[material] === 'textile' || material === 'leather' ? 'upholstery' : 'solid'
    const finish = pick(FINISH[material] || ['natural'])
    const second = rnd() < 0.6 ? some(SECOND[fam] || SECOND.other, int(1, 2)).filter((m) => m !== material) : []
    let width = int(W[0], W[1]), depth = int(D[0], D[1]), height = int(H[0], H[1])
    if (cat === 'sideboard' && material === 'walnut' && i % 5 === 0) width = pick([176, 178, 180, 182, 184, 185])
    width = cat === 'rug' ? round(width, 10) : width; depth = cat === 'rug' ? round(depth, 10) : depth
    if (cat === 'rug' && depth > width) [width, depth] = [depth, width]
    let usd = P[0] + Math.pow(rnd(), 1.6) * (P[1] - P[0])
    if (vintage && ['1950s', '1960s', '1930s'].includes(period)) usd *= 1.25
    if (material === 'rosewood' || material === 'travertine') usd *= 1.15
    if (cat === 'sideboard' && material === 'walnut' && i % 4 === 1) usd = 3600 + rnd() * 900 // sits around the $4,000 line
    const local = Math.max(STEP[seller.currency], round(usd / FX[seller.currency], STEP[seller.currency]))
    const r = rnd()
    const availability = vintage ? (r < 0.72 ? 'in_stock' : r < 0.84 ? 'reserved' : 'sold') : r < 0.5 ? 'in_stock' : r < 0.93 ? 'made_to_order' : 'sold'
    const model = pick(MODEL)
    const designer = vintage ? (rnd() < 0.3 ? 'Unknown maker' : pick(DESIGNERS)) : pick(DESIGNERS.slice(0, -1))
    const year = int(y0, y1)
    const styles = some(STYLE_BY_PERIOD[period], int(1, 2))
    const matLabel = `${construction === 'veneer' ? `${material} veneer` : material}${finish && !['natural'].includes(finish) ? `, ${finish}` : ''}`
    pieces.push({
      id: `pc_${String(n).padStart(4, '0')}`,
      title: `${model} ${LABEL[cat]}${cat === 'sideboard' || cat === 'dining_table' || cat === 'bookcase' ? ` ${width}` : ''}`,
      category: cat, category_synonyms: syn,
      designer, seller_id: seller.id,
      year, period, styles,
      materials: [{ name: material, family: fam, construction, finish }, ...second.map((m) => ({ name: m === 'cane' ? 'rattan' : m, family: FAMILY[m === 'cane' ? 'rattan' : m] || 'other', construction: 'detail', finish: null }))],
      dimensions_cm: { width, depth, height, ...(cat === 'dining_table' && rnd() < 0.25 ? { extended_width: width + int(40, 100) } : {}), ...(cat === 'lounge_chair' || cat === 'sofa' || cat === 'dining_chair' ? { seat_height: int(38, 47) } : {}) },
      weight_kg: Math.max(1, Math.round((width * depth * height) / 1e4 * (fam === 'stone' ? 0.9 : 0.25))),
      price: { amount: local, currency: seller.currency, price_on_request: usd > 9000 && rnd() < 0.3 },
      availability, quantity: availability === 'sold' ? 0 : vintage ? 1 : int(1, 8), lead_time_weeks: availability === 'made_to_order' ? int(4, 16) : null,
      condition: vintage ? pick(CONDITION) : 'new',
      description: `${vintage ? `${period === '19th century' ? 'Antique' : 'Vintage'} ${LABEL[cat].toLowerCase()} from ${year}` : `${LABEL[cat]} made ${availability === 'made_to_order' ? 'to order' : 'in small runs'}`} in ${matLabel}${second.length ? ` with ${second.join(' and ')} details` : ''}. ${designer === 'Unknown maker' ? 'Maker unknown, ' : `By ${designer}, `}${styles.join(' and ')} in feel.${vintage ? ` Condition: ${pick(CONDITION)}.` : ''}`,
      listed_at: new Date(Date.UTC(2026, 0, 1) + int(0, 330) * 86400000).toISOString().slice(0, 10),
    })
  }
}

writeFileSync(new URL('../data/sellers.json', import.meta.url), JSON.stringify(sellers))
writeFileSync(new URL('../data/pieces.json', import.meta.url), JSON.stringify(pieces))
writeFileSync(new URL('../data/fx.json', import.meta.url), JSON.stringify(FX))
const walnutSb = pieces.filter((p) => p.category === 'sideboard' && p.materials[0].name === 'walnut')
const fit = walnutSb.filter((p) => p.dimensions_cm.width < 180 && p.price.amount * FX[p.price.currency] < 4000 && p.availability !== 'sold')
console.log(`${sellers.length} sellers, ${pieces.length} pieces, ${walnutSb.length} walnut sideboards, ${fit.length} fit the example`)
