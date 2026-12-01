// @guide:projects
// Projects are the account-bound part: they need sign-in and the projects scopes.
// One write tool, update_project, takes a list of changes and applies them all or none. A designer's
// "swap the Forma for the Linea and move the rug to the bedroom" is one call and one atomic write,
// not three calls that can half-succeed.
import { z } from 'zod'
import { catalog, CatalogError, type Piece, type Project } from '../catalog.ts'
import * as V from '../vocab.ts'
import { card, priceIn, money, convert, row } from '../shape.ts'
import { defineTool, ToolError, type Ctx } from './types.ts'

const me = (ctx: Ctx) => { if (!ctx.account) throw new ToolError('Sign in first: projects belong to an account.'); return ctx.account.id }

/** Finds a project by id or by name. Names are what people say; ids are what the model gets back. */
export async function findProject(account: string, ref: string): Promise<Project | null> {
  if (ref.startsWith('prj_')) return catalog.project(account, ref).catch((e) => { if (e instanceof CatalogError && e.status === 404) return null; throw e })
  const all = await catalog.projects(account)
  const exact = all.filter((p) => p.name.toLowerCase() === ref.toLowerCase().trim())
  if (exact.length === 1) return exact[0]!
  const loose = all.filter((p) => p.name.toLowerCase().includes(ref.toLowerCase().trim()))
  if (exact.length > 1 || loose.length > 1) throw new ToolError(`More than one project matches "${ref}".`, { projects: (exact.length ? exact : loose).map((p) => ({ id: p.id, name: p.name, client: p.client })) })
  return loose[0] ?? null
}

async function priced(p: Project) {
  const pieces = await catalog.many(p.items.map((i) => i.piece_id))
  const byId = new Map(pieces.map((x) => [x.id, x]))
  return p.items.map((i) => ({ item: i, piece: byId.get(i.piece_id) ?? null }))
}
function summary(p: Project, lines: Awaited<ReturnType<typeof priced>>) {
  const cur = p.currency
  const rooms: Record<string, { count: number; total: number }> = {}
  let total = 0, unpriced = 0
  for (const { item, piece } of lines) {
    const v = piece ? priceIn(piece, cur) : null
    rooms[item.room] ??= { count: 0, total: 0 }
    rooms[item.room]!.count += item.quantity
    if (v === null) unpriced++; else { rooms[item.room]!.total += v * item.quantity; total += v * item.quantity }
  }
  return {
    id: p.id, name: p.name, client: p.client, pieces: lines.reduce((n, l) => n + l.item.quantity, 0),
    rooms: Object.fromEntries(Object.entries(rooms).map(([r, x]) => [r, `${x.count} piece${x.count === 1 ? '' : 's'}, ${money(x.total, cur)}`])),
    total: money(total, cur), ...(p.budget ? { budget: money(p.budget, cur), left: money(p.budget - total, cur), over_budget: total > p.budget } : {}),
    ...(unpriced ? { not_counted: `${unpriced} piece${unpriced === 1 ? '' : 's'} with price on request` } : {}),
  }
}

export const listProjects = defineTool({
  name: 'list_projects',
  title: 'List projects',
  scope: 'projects:read',
  annotations: { readOnlyHint: true },
  description: 'The signed-in user’s projects (bundles of saved pieces, often one per client or home) with piece counts, totals and budget left. Use to find which project to work in. Open one with get_project.',
  input: z.object({}),
  async run(_a, ctx) {
    const all = await catalog.projects(me(ctx))
    const out = await Promise.all(all.slice(0, 20).map(async (p) => summary(p, await priced(p))))
    return { result: { projects: out, ...(all.length === 0 ? { tip: 'No projects yet. update_project with a new name creates one.' } : {}) } }
  },
})

export const getProject = defineTool({
  name: 'get_project',
  title: 'Open a project',
  scope: 'projects:read',
  widget: 'project',
  annotations: { readOnlyHint: true },
  description: 'Open one project by id or name: its pieces grouped by room, with current price, availability and notes, plus warnings when a saved piece has since sold, been reserved or changed price. Shows a project board in chat when the app supports it.',
  input: z.object({ project: z.string().describe('Project id (prj_...) or its name.') }),
  async run(a, ctx) {
    const p = await findProject(me(ctx), a.project)
    if (!p) throw new ToolError(`No project called "${a.project}". list_projects shows them all.`)
    const lines = await priced(p)
    const rooms: Record<string, unknown[]> = {}
    const warnings: string[] = []
    for (const { item, piece } of lines) {
      if (!piece) { warnings.push(`${item.piece_id} is no longer listed.`); continue }
      ;(rooms[item.room] ??= []).push({ ...row(piece, p.currency), quantity: item.quantity, ...(item.note ? { note: item.note } : {}) })
      if (piece.availability === 'sold') warnings.push(`${piece.title} (${piece.id}) has sold. search_pieces with similar_to finds a replacement.`)
      if (piece.availability === 'reserved') warnings.push(`${piece.title} is reserved by someone else.`)
      if (item.price_at_save && (item.price_at_save.amount !== piece.price.amount || item.price_at_save.currency !== piece.price.currency)) warnings.push(`${piece.title} changed price since it was saved: ${money(item.price_at_save.amount, item.price_at_save.currency)} → ${money(piece.price.amount, piece.price.currency)}.`)
    }
    return {
      result: { ...summary(p, lines), ...(Object.keys(p.brief ?? {}).length ? { brief: p.brief } : {}), by_room: rooms, ...(warnings.length ? { warnings } : {}) },
      meta: { project: { id: p.id, name: p.name, client: p.client, budget: p.budget, currency: p.currency }, items: lines.filter((l) => l.piece).map((l) => ({ ...card(l.piece!, p.currency), room: l.item.room, quantity: l.item.quantity, note: l.item.note })) },
    }
  },
})

const change = z.object({
  action: z.enum(['add', 'remove', 'swap', 'move', 'note']).describe('add a piece; remove it; swap it for another (keeps its room and note); move it to another room; set its note.'),
  piece_id: z.string().describe('The piece to add, remove, move or annotate. For swap: the piece going out.'),
  replace_with: z.string().optional().describe('swap only: the piece coming in.'),
  room: z.string().optional().describe('add or move: room name, e.g. "Living room". Free text.'),
  note: z.string().max(300).optional().describe('add, swap or note: why it is there, e.g. "client loved the grain".'),
  quantity: z.number().int().min(1).max(50).optional().describe('add only, e.g. 6 dining chairs.'),
})

export const updateProject = defineTool({
  name: 'update_project',
  title: 'Update a project',
  scope: 'projects:write',
  widget: 'project',
  annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: false },
  description: [
    'Save, remove, swap and move pieces in a project, and set its client, budget or brief. Creates the project if the name is new.',
    'Send every change the user asked for in one call: they are applied together or not at all, so a failed swap never leaves half a room.',
    'Example: swap pc_0012 for pc_0044 and add a rug to the bedroom is changes [{action:"swap",piece_id:"pc_0012",replace_with:"pc_0044"},{action:"add",piece_id:"pc_0301",room:"Bedroom"}].',
    'Returns the new totals and budget left.',
  ].join(' '),
  input: z.object({
    project: z.string().describe('Project id (prj_...) or name. A new name creates a project.'),
    changes: z.array(change).max(30).default([]),
    client: z.string().max(120).optional().describe('Client name for the project.'),
    budget: z.number().positive().optional().describe('Budget for the whole project, in its currency.'),
    currency: z.string().optional().describe('Currency the project is costed in, set when creating. Default USD.'),
    brief: z.string().max(2000).optional().describe('The client brief in a few lines, kept with the project.'),
  }),
  async run(a, ctx) {
    const acc = me(ctx)
    let p = await findProject(acc, a.project)
    const created = !p
    if (!p) {
      if (a.project.startsWith('prj_')) throw new ToolError(`No project with id ${a.project}. Use list_projects, or give a name to create one.`)
      p = await catalog.createProject(acc, { name: a.project.trim().slice(0, 120), client: a.client ?? null, budget: a.budget ?? null, currency: V.currency(a.currency), brief: a.brief ? { text: a.brief } : {} })
    } else if (a.client !== undefined || a.budget !== undefined || a.brief !== undefined || a.currency !== undefined) {
      p = await catalog.updateProject(acc, p.id, { ...(a.client !== undefined ? { client: a.client } : {}), ...(a.budget !== undefined ? { budget: a.budget } : {}), ...(a.brief !== undefined ? { brief: { ...(p.brief ?? {}), text: a.brief } } : {}), ...(a.currency !== undefined ? { currency: V.currency(a.currency) } : {}) })
    }
    const ops = a.changes.map((c, i) => {
      if (c.action === 'swap' && !c.replace_with) throw new ToolError(`Change ${i + 1} is a swap without replace_with. Say which piece comes in.`)
      if (c.action === 'move' && !c.room) throw new ToolError(`Change ${i + 1} is a move without room.`)
      if (c.action === 'note' && c.note === undefined) throw new ToolError(`Change ${i + 1} sets a note but has no note.`)
      return c.action === 'swap' ? { op: 'swap', from: c.piece_id, to: c.replace_with, note: c.note } : c.action === 'move' ? { op: 'move', piece_id: c.piece_id, room: c.room } : c.action === 'note' ? { op: 'note', piece_id: c.piece_id, note: c.note } : c.action === 'remove' ? { op: 'remove', piece_id: c.piece_id } : { op: 'add', piece_id: c.piece_id, room: c.room, note: c.note, quantity: c.quantity }
    })
    if (ops.length) {
      try { p = await catalog.applyChanges(acc, p.id, ops) }
      catch (e) {
        if (e instanceof CatalogError && (e.status === 422 || e.status === 409)) throw new ToolError(`Nothing was changed: ${e.message}`, { project: p.id, tip: e.code === 'not_in_project' ? 'get_project shows what is in it.' : e.code === 'unknown_piece' ? 'Use ids from search results.' : 'Try again.' })
        throw e
      }
    }
    const lines = await priced(p)
    const did = a.changes.map((c) => c.action === 'swap' ? `swapped ${c.piece_id} for ${c.replace_with}` : c.action === 'add' ? `added ${c.piece_id}${c.room ? ` to ${c.room}` : ''}${c.quantity && c.quantity > 1 ? ` ×${c.quantity}` : ''}` : c.action === 'move' ? `moved ${c.piece_id} to ${c.room}` : c.action === 'note' ? `noted ${c.piece_id}` : `removed ${c.piece_id}`)
    return {
      result: { ...(created ? { created: true } : {}), done: did.length ? did : ['details saved'], project: summary(p, lines) },
      meta: { project: { id: p.id, name: p.name, client: p.client, budget: p.budget, currency: p.currency }, items: lines.filter((l) => l.piece).map((l) => ({ ...card(l.piece!, p!.currency), room: l.item.room, quantity: l.item.quantity, note: l.item.note })) },
    }
  },
})

// shipping: a rough demo rule, labelled as an estimate everywhere it appears
const REGION: Record<string, string> = { BE: 'europe', FR: 'europe', DK: 'europe', SE: 'europe', IT: 'europe', NL: 'europe', DE: 'europe', PT: 'europe', ES: 'europe', GB: 'uk', US: 'north_america', CA: 'north_america', MX: 'north_america', JP: 'asia_pacific', AU: 'asia_pacific' }
function shipping(piece: Piece, to: string | undefined, cur: string): { usd: number; note?: string } | null {
  if (!to) return null
  const from = piece.seller.country
  const v = priceIn(piece, 'USD') ?? 1000
  const ships = piece.seller.ships_to.includes('worldwide') || piece.seller.ships_to.includes(REGION[to] ?? '')
  if (from !== to && !ships) return { usd: 0, note: `${piece.seller.name} does not ship to ${to}` }
  const rate = from === to ? [0.03, 80] : REGION[from] === REGION[to] ? [0.06, 150] : [0.12, 400]
  return { usd: Math.max(rate[1]!, v * rate[0]!) + (piece.weight_kg > 80 ? 150 : 0) }
}

export const projectCost = defineTool({
  name: 'project_cost',
  title: 'Cost summary',
  scope: 'projects:read',
  widget: 'project',
  annotations: { readOnlyHint: true },
  description: 'Cost summary for a whole project or one room in it: subtotal per room, all prices in one currency, estimated shipping to the delivery country, budget left, the longest lead time, and anything that blocks ordering (sold, reserved, price on request). Use when the user asks what a room or project costs or whether it fits the budget.',
  input: z.object({
    project: z.string().describe('Project id or name.'),
    room: z.string().optional().describe('Only this room.'),
    deliver_to: z.string().length(2).optional().describe('ISO country code for the shipping estimate, e.g. US, BE.'),
    currency: z.string().optional().describe('Show the summary in this currency instead of the project’s own.'),
  }),
  async run(a, ctx) {
    const p = await findProject(me(ctx), a.project)
    if (!p) throw new ToolError(`No project called "${a.project}". list_projects shows them all.`)
    const cur = a.currency ? V.currency(a.currency) : p.currency
    let lines = await priced(p)
    if (a.room) {
      const rooms = [...new Set(lines.map((l) => l.item.room))]
      lines = lines.filter((l) => l.item.room.toLowerCase() === a.room!.toLowerCase())
      if (!lines.length) throw new ToolError(`Room "${a.room}" has no pieces in this project.`, { rooms })
    }
    const to = a.deliver_to?.toUpperCase()
    const byRoom: Record<string, { items: string[]; subtotal: number }> = {}
    let subtotal = 0, ship = 0, lead = 0
    const blockers: string[] = [], noShip: string[] = []
    for (const { item, piece } of lines) {
      if (!piece) { blockers.push(`${item.piece_id} is no longer listed`); continue }
      const v = priceIn(piece, cur)
      const r = (byRoom[item.room] ??= { items: [], subtotal: 0 })
      r.items.push(`${piece.title}${item.quantity > 1 ? ` ×${item.quantity}` : ''}: ${v === null ? 'price on request' : money(v * item.quantity, cur)}`)
      if (v !== null) { r.subtotal += v * item.quantity; subtotal += v * item.quantity } else blockers.push(`${piece.title}: price on request`)
      if (piece.availability === 'sold') blockers.push(`${piece.title} has sold`)
      if (piece.availability === 'reserved') blockers.push(`${piece.title} is reserved`)
      if (piece.availability === 'made_to_order') lead = Math.max(lead, piece.lead_time_weeks ?? 0)
      const s = shipping(piece, to, cur)
      if (s?.note) noShip.push(s.note); else if (s) ship += convert(s.usd, 'USD', cur) * (piece.quantity > 1 ? Math.min(item.quantity, 3) : 1)
    }
    const total = subtotal + ship
    return {
      result: {
        project: p.name, ...(a.room ? { room: a.room } : {}), currency: cur,
        rooms: Object.fromEntries(Object.entries(byRoom).map(([k, v]) => [k, { items: v.items, subtotal: money(v.subtotal, cur) }])),
        subtotal: money(subtotal, cur),
        shipping: to ? `${money(ship, cur)} estimated to ${to}` : 'Give deliver_to for a shipping estimate.',
        total: money(total, cur),
        ...(p.budget && !a.room ? { budget: money(convert(p.budget, p.currency, cur), cur), left: money(convert(p.budget, p.currency, cur) - total, cur), within_budget: total <= convert(p.budget, p.currency, cur) } : {}),
        longest_lead_time: lead ? `${lead} weeks (made to order)` : 'everything is in stock',
        ...(blockers.length ? { before_ordering: blockers } : {}),
        ...(noShip.length ? { shipping_problems: [...new Set(noShip)] } : {}),
        note: 'Exchange rates and shipping are demo estimates.',
      },
      meta: { project: { id: p.id, name: p.name, client: p.client, budget: p.budget, currency: cur }, items: lines.filter((l) => l.piece).map((l) => ({ ...card(l.piece!, cur), room: l.item.room, quantity: l.item.quantity, note: l.item.note })) },
    }
  },
})

const HEX: Record<string, string> = { walnut: '#6b4430', oak: '#c89f6c', teak: '#9a6334', rosewood: '#5a2a1f', ash: '#dcc7a1', elm: '#a9814f', cherry: '#93452b', beech: '#d9b98c', travertine: '#e4d6bf', marble: '#ecebe7', steel: '#3b3f45', brass: '#c49a3c', aluminium: '#b9bec4', glass: '#cfe3e6', lacquer: '#2a2a2e', ceramic: '#d8cfc2', rattan: '#c9a56b', jute: '#c4a77a', paper: '#f4efe6', leather: '#8a4b26', boucle: '#ece6da', wool: '#b9a58c', velvet: '#5f6b45', linen: '#d6ccb8', mohair: '#c9c1a6', silk: '#efe8da' }

export const getMoodboard = defineTool({
  name: 'get_moodboard',
  title: 'Mood board',
  scope: 'catalog:read',
  widget: 'project',
  annotations: { readOnlyHint: true },
  description: 'Everything needed for a mood board or a room visual: high-resolution image links per piece (front, material close-up, in a room), a colour palette from the materials, and one paragraph describing the room for an image generator. Give a project (and optionally a room) or a list of piece ids.',
  input: z.object({
    project: z.string().optional().describe('Project id or name. Needs sign-in.'),
    room: z.string().optional(),
    ids: z.array(z.string()).max(12).optional().describe('Or these pieces, without a project.'),
  }),
  async run(a, ctx) {
    let pieces: Piece[] = [], label = 'Mood board', room = a.room
    if (a.project) {
      const p = await findProject(me(ctx), a.project)
      if (!p) throw new ToolError(`No project called "${a.project}".`)
      const lines = (await priced(p)).filter((l) => l.piece && (!a.room || l.item.room.toLowerCase() === a.room.toLowerCase()))
      pieces = lines.map((l) => l.piece!); label = `${p.name}${a.room ? ` · ${a.room}` : ''}`
      room ??= lines[0]?.item.room
    } else if (a.ids?.length) pieces = await catalog.many(a.ids)
    else throw new ToolError('Give a project or a list of piece ids.')
    if (!pieces.length) throw new ToolError('There are no pieces to put on the board.')
    const mats = [...new Set(pieces.flatMap((p) => p.materials.map((m) => m.name)))]
    const palette = mats.filter((m) => HEX[m]).slice(0, 8).map((m) => ({ material: m, hex: HEX[m] }))
    const visual = `A ${room && room !== 'Unassigned' ? room.toLowerCase() : 'room'} furnished with ${pieces.map((p) => `a ${p.materials[0]!.finish && p.materials[0]!.finish !== 'natural' ? p.materials[0]!.finish + ' ' : ''}${p.materials[0]!.name} ${p.category.replace('_', ' ')} (${p.dimensions_cm.width} cm wide${p.period !== 'contemporary' ? `, ${p.period}` : ''})`).join(', ')}. Palette: ${palette.map((x) => x.material).join(', ')}. Styles: ${[...new Set(pieces.flatMap((p) => p.styles))].join(', ')}. Soft daylight, true-to-scale proportions.`
    return {
      result: {
        board: label,
        pieces: pieces.map((p) => ({ id: p.id, title: p.title, images: Object.fromEntries(p.images.map((i) => [i.view, i.url])) })),
        palette, visual_brief: visual,
      },
      meta: { project: { name: label }, items: pieces.map((p) => ({ ...card(p, 'USD'), room: room ?? '' })), palette },
    }
  },
})
// @end
