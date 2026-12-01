// @guide:server
// Builds one MCP server for one request. The signed-in account is fixed at build time, so a tool can never
// act for anyone else. Tools come from one list; each is checked against the token's scopes before it runs.
import { McpServer } from '@modelcontextprotocol/server'
import { registerAppTool, registerAppResource, RESOURCE_MIME_TYPE } from '@modelcontextprotocol/ext-apps/server'
import { z } from 'zod'
import { env } from './env.ts'
import { CatalogError } from './catalog.ts'
import { WIDGET_HTML } from './widget/html.ts'
import { TOOLS } from './tools/index.ts'
import { ToolError, type Ctx, type Tool } from './tools/types.ts'
import * as V from './vocab.ts'

export const WIDGET_URI = 'ui://furnish/board-v1.html'

export const INSTRUCTIONS = [
  'Furnish searches furniture, lighting and rugs listed by independent galleries, studios and makers, and keeps the user’s projects.',
  'Typical flow: shortlist_for_room for a brief, or search_pieces for one piece; get_pieces or compare_pieces to decide; update_project to save; project_cost for totals; get_moodboard for pictures.',
  'Filters are hard limits. Never present a near miss as a match; offer it and say what it misses by.',
  'Prices may be listed in other currencies; results show the listing price and the converted one. Rates and shipping are estimates.',
  'Pieces are identified by ids like pc_0123 and projects by prj_... ids or by name. Use ids from results; never invent them.',
  'This is a demonstration catalogue: every gallery, maker and piece is fictional.',
].join(' ')

/** Runs a tool and turns its outcome into an MCP result: text for the model, _meta for the widget only. */
export async function runTool(t: Tool, args: unknown, ctx: Ctx) {
  if (!ctx.scopes.includes(t.scope)) {
    return { isError: true, content: [{ type: 'text' as const, text: JSON.stringify({ error: `This needs the ${t.scope} permission, which this connection was not given.`, fix: 'Disconnect and connect Furnish again, and allow saving to projects.' }) }] }
  }
  try {
    const out = await t.run(t.input.parse(args) as never, ctx)
    return { content: [{ type: 'text' as const, text: JSON.stringify(out.result) }], structuredContent: out.result, ...(out.meta ? { _meta: out.meta } : {}) }
  } catch (e) {
    const msg = e instanceof ToolError ? { error: e.message, ...(e.hint ?? {}) }
      : e instanceof z.ZodError ? { error: 'Some arguments are not valid.', problems: e.issues.map((i) => `${i.path.join('.') || 'input'}: ${i.message}`) }
      : e instanceof CatalogError && e.status >= 500 ? { error: 'The catalogue is not answering right now. Try again in a moment.' }
      : e instanceof CatalogError ? { error: e.message }
      : { error: 'Something went wrong on the Furnish side. Try again.' }
    if (!(e instanceof ToolError) && !(e instanceof z.ZodError)) console.error(t.name, e)
    return { isError: true, content: [{ type: 'text' as const, text: JSON.stringify(msg) }] }
  }
}

export function buildServer(ctx: Ctx) {
  const server = new McpServer({ name: 'furnish', title: 'Furnish', version: '1.0.0', websiteUrl: env.base } as never, { instructions: INSTRUCTIONS })
  const catalogOrigin = new URL(env.catalog).origin

  for (const t of TOOLS) {
    const config = { title: t.title, description: t.description, inputSchema: t.input, annotations: { title: t.title, ...t.annotations } }
    const cb = async (args: unknown) => runTool(t, args, ctx) as never
    if (t.widget) {
      registerAppTool(server, t.name, { ...config, _meta: { ui: { resourceUri: WIDGET_URI }, 'openai/outputTemplate': WIDGET_URI, 'openai/widgetAccessible': true, 'openai/toolInvocation/invoking': `${t.title}…`, 'openai/toolInvocation/invoked': t.title } } as never, cb)
    } else {
      server.registerTool(t.name, config as never, cb)
    }
  }

  registerAppResource(server, 'Furnish board', WIDGET_URI, { description: 'Cards for search results and a board for projects.' }, async () => ({
    contents: [{
      uri: WIDGET_URI, mimeType: RESOURCE_MIME_TYPE, text: WIDGET_HTML,
      _meta: {
        ui: { csp: { resourceDomains: [catalogOrigin] }, prefersBorder: false },
        'openai/widgetCSP': { resource_domains: [catalogOrigin], connect_domains: [] },
        'openai/widgetDescription': 'Shows furniture results as cards with Save buttons, or a project board grouped by room with a budget bar.',
      },
    }],
  }))

  server.registerResource('Vocabulary', 'furnish://vocabulary', { title: 'Catalogue vocabulary', description: 'Categories with their synonyms, materials, periods and styles the catalogue understands.', mimeType: 'application/json' }, async (uri) => ({
    contents: [{ uri: uri.href, mimeType: 'application/json', text: JSON.stringify({ categories: V.CATEGORIES, materials: V.MATERIALS, material_families: ['wood', 'stone', 'metal', 'textile', 'natural fibre'], periods: V.PERIODS, styles: V.STYLES, currencies: ['USD', 'EUR', 'GBP', 'DKK', 'SEK', 'JPY', 'AUD', 'CAD'] }) }],
  }))

  server.registerPrompt('furnish_a_room', {
    title: 'Furnish a room',
    description: 'Start from a client brief and end with a saved, costed room.',
    argsSchema: z.object({ brief: z.string().describe('The client brief: room, style, sizes, budget.') }),
  }, ({ brief }) => ({
    messages: [{ role: 'user', content: { type: 'text', text: `Here is a client brief:\n\n${brief}\n\nUse Furnish to: 1) make a shortlist with shortlist_for_room, 2) show me the options per slot and the suggested set, 3) after I choose, save the picks to a project named after the client with update_project, 4) give me the project_cost, 5) build a mood board with get_moodboard.` } }],
  }))
  return server
}
// @end
