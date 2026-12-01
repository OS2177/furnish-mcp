// @guide:tool-shape
// Every tool is a plain object: a name, words for the model, a Zod schema, the scope it needs, and a run
// function. The MCP server registers these; the guide's tool lab calls the same run functions directly,
// so what you see in the lab is exactly what a model receives.
import type { z } from 'zod'
import type { Account } from '../catalog.ts'

export type Scope = 'catalog:read' | 'projects:read' | 'projects:write'
export interface Ctx { account: Account | null; scopes: Scope[] }
export interface ToolOutput { result: Record<string, unknown>; meta?: Record<string, unknown> }

export interface Tool<S extends z.ZodObject = z.ZodObject> {
  name: string
  title: string
  description: string
  input: S
  scope: Scope
  widget?: 'pieces' | 'project'
  annotations: { readOnlyHint: boolean; destructiveHint?: boolean; idempotentHint?: boolean; openWorldHint?: boolean }
  run: (args: z.infer<S>, ctx: Ctx) => Promise<ToolOutput>
}
/** A problem the model can fix. The message says what went wrong and what to do instead. */
export class ToolError extends Error {
  hint?: Record<string, unknown>
  constructor(message: string, hint?: Record<string, unknown>) { super(message); this.hint = hint }
}
export const defineTool = <S extends z.ZodObject>(t: Tool<S>) => t
// @end
