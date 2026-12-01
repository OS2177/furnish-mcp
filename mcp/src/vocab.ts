// @guide:vocab
// The words designers use, mapped to the catalogue's exact values. A model will say "credenza", "70 inches",
// "solid walnut", "mid-century" or "€"; the backend wants category=sideboard, width_max=177.8, construction=solid,
// period=1950s,1960s and currency=EUR. Doing this mapping here, in code, means the model never has to guess.

export const CATEGORIES: Record<string, string[]> = {
  sideboard: ['sideboard', 'sideboards', 'credenza', 'credenzas', 'buffet', 'buffets', 'sideboard cabinet', 'enfilade', 'dressoir'],
  media_console: ['media console', 'tv stand', 'tv unit', 'tv console', 'media cabinet', 'low console', 'console'],
  dining_table: ['dining table', 'dining tables', 'kitchen table', 'table'],
  coffee_table: ['coffee table', 'coffee tables', 'cocktail table', 'low table'],
  side_table: ['side table', 'side tables', 'end table', 'occasional table', 'accent table'],
  desk: ['desk', 'desks', 'writing desk', 'work table', 'secretary'],
  dining_chair: ['dining chair', 'dining chairs', 'side chair', 'chair', 'chairs'],
  lounge_chair: ['lounge chair', 'lounge chairs', 'armchair', 'armchairs', 'easy chair', 'club chair', 'accent chair', 'reading chair'],
  sofa: ['sofa', 'sofas', 'couch', 'couches', 'settee', 'loveseat'],
  bench: ['bench', 'benches', 'entry bench'],
  stool: ['stool', 'stools', 'bar stool', 'counter stool'],
  bookcase: ['bookcase', 'bookcases', 'shelving', 'shelf', 'shelves', 'bookshelf', 'wall unit', 'etagere'],
  bed: ['bed', 'beds', 'bed frame', 'platform bed'],
  nightstand: ['nightstand', 'nightstands', 'bedside table', 'night table'],
  cabinet: ['cabinet', 'cabinets', 'armoire', 'cupboard', 'vitrine', 'display cabinet', 'highboard'],
  floor_lamp: ['floor lamp', 'floor lamps', 'standing lamp'],
  table_lamp: ['table lamp', 'table lamps', 'desk lamp', 'lamp'],
  pendant: ['pendant', 'pendants', 'pendant lamp', 'ceiling light', 'chandelier', 'hanging lamp'],
  mirror: ['mirror', 'mirrors', 'wall mirror', 'floor mirror'],
  rug: ['rug', 'rugs', 'carpet', 'runner'],
}
const CAT_LOOKUP = new Map(Object.entries(CATEGORIES).flatMap(([id, words]) => [[id, id], [id.replace('_', ' '), id], ...words.map((w) => [w, id] as [string, string])]))

export function category(word: string | undefined): { id?: string; unknown?: string } {
  if (!word) return {}
  const w = word.toLowerCase().trim()
  const id = CAT_LOOKUP.get(w) ?? CAT_LOOKUP.get(w.replace(/e?s$/, ''))
  return id ? { id } : { unknown: word }
}

export const MATERIALS = ['walnut', 'oak', 'teak', 'rosewood', 'ash', 'elm', 'cherry', 'beech', 'travertine', 'marble', 'steel', 'brass', 'aluminium', 'glass', 'lacquer', 'ceramic', 'rattan', 'jute', 'paper', 'leather', 'boucle', 'wool', 'velvet', 'linen', 'mohair', 'silk']
export const FAMILIES: Record<string, string> = { wood: 'wood', timber: 'wood', wooden: 'wood', stone: 'stone', metal: 'metal', textile: 'textile', fabric: 'textile', upholstered: 'textile', 'natural fibre': 'natural fibre', wicker: 'natural fibre', cane: 'natural fibre' }
const MAT_ALIAS: Record<string, string> = { aluminum: 'aluminium', bouclé: 'boucle', chrome: 'steel', 'stainless steel': 'steel', iron: 'steel', bronze: 'brass', 'brushed brass': 'brass', marble: 'marble', limestone: 'travertine', stone: 'travertine', lacquered: 'lacquer', 'walnut wood': 'walnut', 'oak wood': 'oak', linnen: 'linen', cane: 'rattan', wicker: 'rattan', sisal: 'jute', porcelain: 'ceramic', stoneware: 'ceramic' }

/** "solid walnut" → { material: walnut, construction: solid }; "stone" → { family: stone }. */
export function material(word: string): { material?: string; family?: string; construction?: 'solid' | 'veneer'; unknown?: string } {
  let w = word.toLowerCase().trim()
  let construction: 'solid' | 'veneer' | undefined
  if (/^solid\s+/.test(w)) { construction = 'solid'; w = w.replace(/^solid\s+/, '') }
  if (/\s+veneer(ed)?$/.test(w) || /^veneer(ed)?\s+/.test(w)) { construction = 'veneer'; w = w.replace(/\s+veneer(ed)?$|^veneer(ed)?\s+/, '') }
  if (FAMILIES[w]) return { family: FAMILIES[w], construction }
  const m = MATERIALS.includes(w) ? w : MAT_ALIAS[w]
  return m ? { material: m, construction } : { unknown: word }
}

export const PERIODS = ['contemporary', '2000s', '1990s', '1980s', '1970s', '1960s', '1950s', '1930s', 'early 20th century', '19th century']
const PERIOD_ALIAS: Record<string, string[]> = {
  'mid-century': ['1950s', '1960s'], 'mid century': ['1950s', '1960s'], midcentury: ['1950s', '1960s'], 'mid-century modern': ['1950s', '1960s'], mcm: ['1950s', '1960s'],
  vintage: ['1950s', '1960s', '1970s', '1980s', '1990s', '2000s'], antique: ['19th century', 'early 20th century'], 'art deco': ['1930s'], deco: ['1930s'],
  new: ['contemporary'], modern: ['contemporary'], current: ['contemporary'], seventies: ['1970s'], sixties: ['1960s'], fifties: ['1950s'], eighties: ['1980s'], '70s': ['1970s'], '60s': ['1960s'], '50s': ['1950s'], '80s': ['1980s'], '90s': ['1990s'],
}
export function periods(words: string[] | undefined): { ids: string[]; unknown: string[] } {
  const ids = new Set<string>(), unknown: string[] = []
  for (const raw of words ?? []) {
    const w = raw.toLowerCase().trim()
    if (PERIODS.includes(w)) ids.add(w)
    else if (PERIOD_ALIAS[w]) PERIOD_ALIAS[w].forEach((p) => ids.add(p))
    else if (/^(1[89]|20)\d0s$/.test(w)) ids.add(w)
    else if (/^\d{4}$/.test(w)) { const y = +w; ids.add(y >= 2016 ? 'contemporary' : y < 1900 ? '19th century' : y < 1930 ? 'early 20th century' : `${Math.floor(y / 10) * 10}s`) }
    else unknown.push(raw)
  }
  return { ids: [...ids], unknown }
}

export const STYLES = ['mid-century', 'scandinavian', 'minimalist', 'japandi', 'organic', 'brutalist', 'wabi-sabi', 'contemporary', 'postmodern', 'memphis', 'italian modern', 'space age', 'art deco', 'bauhaus', 'arts and crafts', 'antique', 'rustic']

const SYMBOL: Record<string, string> = { $: 'USD', 'us$': 'USD', usd: 'USD', dollar: 'USD', dollars: 'USD', '€': 'EUR', eur: 'EUR', euro: 'EUR', euros: 'EUR', '£': 'GBP', gbp: 'GBP', pound: 'GBP', pounds: 'GBP', dkk: 'DKK', sek: 'SEK', '¥': 'JPY', jpy: 'JPY', yen: 'JPY', aud: 'AUD', 'a$': 'AUD', cad: 'CAD', 'c$': 'CAD' }
export const currency = (c: string | undefined) => (c ? SYMBOL[c.toLowerCase().trim()] ?? c.toUpperCase().trim() : 'USD')

export const IN = 2.54
export const toCm = (v: number | undefined, unit: 'cm' | 'in' | 'm' | 'mm' = 'cm') => v === undefined ? undefined : unit === 'in' ? v * IN : unit === 'm' ? v * 100 : unit === 'mm' ? v / 10 : v
// @end
