// The show_diagram tool: name, description and input for Claude, and what the
// call line in the chat shows.

import { sanitizeInline, stripUnsafe } from './sanitize.js'

export const TOOL_NAME = 'show_diagram'
/**
 * The full tool name as the engine reports it in hooks. Written out instead of
 * built from TOOL_NAME, so the hook matchers stay plain literals.
 */
export const TOOL = 'mcp__chatmaid__show_diagram'

export const TOOL_DESCRIPTION = `Shows the user a Mermaid diagram as a text picture directly in the chat.

Use it when:
- the user wants to see a diagram ("show me", "draw", "visualize"),
- a picture makes a flow, a structure or relationships clearer than text.

Do not use it when you only write or change Mermaid code in a file.
That is not drawn automatically, and it should not be.

Supported: flowchart/graph, stateDiagram-v2, sequenceDiagram, classDiagram,
erDiagram, xychart-beta, timeline, gitGraph, gantt, mindmap, pie. Not supported: C4 and others.

Notes:
- The picture is limited to the terminal width. With many nodes prefer
  "flowchart TD" over "LR", or split the diagram.
- The user sees the picture directly. Do not repeat it in your answer.
- If the picture ends up far up in the chat after long output and matters for
  your conclusion, call the tool again at the end.`

// Must match the declaration in tool-types.d.ts.
export const INPUT_SCHEMA = {
  type: 'object',
  properties: {
    source: {
      type: 'string',
      description: 'The Mermaid text, starting with the header line (e.g. "flowchart TD"). Without a code fence.',
    },
    title: {
      type: 'string',
      description: 'Short title shown above the picture.',
    },
  },
  required: ['source'],
  additionalProperties: false,
} as const

export type ToolInput = { source: string; title: string | undefined }

/** Checks the tool input. Claude may send anything, so nothing is assumed. */
export function readInput(input: unknown): { ok: true; input: ToolInput } | { ok: false; error: string } {
  const { source, title } = fieldsOf(input)
  if (typeof source !== 'string') {
    return { ok: false, error: 'The Mermaid text in the field "source" is missing.' }
  }
  return { ok: true, input: { source, title: cleanTitle(title) } }
}

function fieldsOf(input: unknown): Record<string, unknown> {
  return typeof input === 'object' && input !== null ? (input as Record<string, unknown>) : {}
}

function cleanTitle(title: unknown): string | undefined {
  const clean = typeof title === 'string' ? sanitizeInline(title.trim()) : ''
  return clean !== '' ? clean : undefined
}

/**
 * What the call line of show_diagram shows. Left alone, it shows the whole
 * Mermaid text as one long line. In the chat the title is enough, because
 * the picture is right below. Expanded (ctrl+o), everything stays visible.
 */
export function callLineInput(input: unknown, isExpanded: boolean | undefined): unknown {
  const fields = fieldsOf(input)
  if (isExpanded) return expandedInput(fields)
  const clean = cleanTitle(fields.title)
  return clean === undefined ? {} : { title: clean }
}

/** The known fields of the input for the expanded call line, with control characters made harmless like everything else we pass on. Unknown fields are dropped. */
function expandedInput(fields: Record<string, unknown>): Record<string, unknown> {
  const { source, title } = fields
  return {
    ...(typeof source === 'string' ? { source: stripUnsafe(source) } : {}),
    ...(typeof title === 'string' ? { title: sanitizeInline(title) } : {}),
  }
}
