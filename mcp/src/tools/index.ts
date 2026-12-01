// The tool list, in the order a designer meets them.
import { searchPieces } from './search.ts'
import { shortlistForRoom } from './shortlist.ts'
import { getPieces, comparePieces } from './pieces.ts'
import { listProjects, getProject, updateProject, projectCost, getMoodboard } from './projects.ts'
import type { Tool } from './types.ts'

export const TOOLS = [shortlistForRoom, searchPieces, getPieces, comparePieces, listProjects, getProject, updateProject, projectCost, getMoodboard] as unknown as Tool[]
