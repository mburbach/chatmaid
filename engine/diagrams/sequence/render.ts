// ============================================================================
// ASCII renderer — sequence diagrams
//
// Renders sequenceDiagram text to ASCII/Unicode art using a column-based layout.
// Each actor occupies a column with a vertical lifeline; messages are horizontal
// arrows between lifelines. Blocks (loop/alt/opt/par) wrap around message groups.
//
// Layout is fundamentally different from flowcharts — no grid or A* pathfinding.
// Instead: actors → columns, messages → rows, all positioned linearly.
// The steps live in layout.ts (where) and draw.ts (how).
// ============================================================================

import { parseSequenceDiagram } from './parser.js'
import type { RenderConfig, DiagramType } from '../../core/types.js'
import { sourceLines } from '../../core/source-lines.js'
import type { Picture } from '../../core/picture.js'
import { computeLayout } from './layout.js'
import { drawSequence } from './draw.js'
import { charsetFor } from './charset.js'

/**
 * Render a Mermaid sequence diagram to ASCII/Unicode text.
 *
 * Pipeline: parse → layout (columns + rows) → draw onto canvas → picture.
 */
function renderSequenceAscii(text: string, config: RenderConfig): Picture {
  const lines = sourceLines(text)
  const diagram = parseSequenceDiagram(lines)
  if (diagram.actors.length === 0) return []

  const layout = computeLayout(diagram)
  return drawSequence(diagram, layout, charsetFor(config.useAscii))
}

export const sequenceType = {
  kind: 'sequence',
  name: 'sequenceDiagram',
  header: /^sequenceDiagram\s*(?:;.*)?$/i,
  render: renderSequenceAscii,
} as const satisfies DiagramType
