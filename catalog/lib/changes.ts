// Applies a batch of project changes in memory, all or nothing. Any bad op throws before anything is saved.
import { piece } from './catalog.ts'
import type { ProjectItem } from './types.ts'

export type Op =
  | { op: 'add'; piece_id: string; room?: string; note?: string; quantity?: number }
  | { op: 'remove'; piece_id: string }
  | { op: 'swap'; from: string; to: string; note?: string }
  | { op: 'move'; piece_id: string; room: string }
  | { op: 'note'; piece_id: string; note: string }

export class ChangeError extends Error {
  code: string; detail?: unknown
  constructor(code: string, message: string, detail?: unknown) { super(message); this.code = code; this.detail = detail }
}

export function applyOps(items: ProjectItem[], ops: Op[], now = new Date().toISOString()): ProjectItem[] {
  const out = items.map((i) => ({ ...i }))
  const at = (id: string) => out.findIndex((i) => i.piece_id === id)
  const snap = (id: string) => { const p = piece(id); if (!p) throw new ChangeError('unknown_piece', `No piece with id ${id}.`, { piece_id: id }); return { amount: p.price.amount, currency: p.price.currency } }
  ops.forEach((o, n) => {
    const where = `change ${n + 1} (${o.op})`
    if (o.op === 'add') {
      const price = snap(o.piece_id)
      const i = at(o.piece_id)
      if (i >= 0) { out[i] = { ...out[i]!, room: o.room ?? out[i]!.room, note: o.note ?? out[i]!.note, quantity: o.quantity ?? out[i]!.quantity }; return }
      out.push({ piece_id: o.piece_id, room: o.room?.trim() || 'Unassigned', note: o.note ?? null, quantity: Math.max(1, o.quantity ?? 1), price_at_save: price, added_at: now })
    } else if (o.op === 'remove') {
      const i = at(o.piece_id); if (i < 0) throw new ChangeError('not_in_project', `${where}: ${o.piece_id} is not in this project.`, { piece_id: o.piece_id })
      out.splice(i, 1)
    } else if (o.op === 'swap') {
      const i = at(o.from); if (i < 0) throw new ChangeError('not_in_project', `${where}: ${o.from} is not in this project, so it cannot be swapped out.`, { piece_id: o.from })
      if (o.from === o.to) throw new ChangeError('same_piece', `${where}: the piece to swap in is the one already there.`)
      const price = snap(o.to)
      const old = out[i]!
      const dup = at(o.to)
      out[i] = { piece_id: o.to, room: old.room, note: o.note ?? old.note, quantity: old.quantity, price_at_save: price, added_at: now }
      if (dup >= 0 && dup !== i) out.splice(dup, 1)
    } else if (o.op === 'move' || o.op === 'note') {
      const i = at(o.piece_id); if (i < 0) throw new ChangeError('not_in_project', `${where}: ${o.piece_id} is not in this project.`, { piece_id: o.piece_id })
      out[i] = o.op === 'move' ? { ...out[i]!, room: o.room.trim() || 'Unassigned' } : { ...out[i]!, note: o.note }
    } else {
      throw new ChangeError('unknown_op', `${where}: unknown change.`)
    }
  })
  return out
}
