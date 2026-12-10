// ============================================================================
// ASCII renderer — ER diagrams
//
// Renders erDiagram text to ASCII/Unicode art.
// Each entity is a 2-section box (header | attributes).
// Relationships are drawn as lines with crow's foot notation at endpoints.
//
// The parts live in ./er/:
//   boxes.ts       content and size of the entity boxes
//   crows-foot.ts  the markers at the ends of a relationship
//   layout.ts      rows, x and y of the boxes, heights of the gaps
//   widths.ts      widens boxes where labels would not fit between lines
//   routes.ts      attachment points, detour columns, lanes in the gaps
//   canvas.ts      canvas that joins lines and finds room for labels
//   draw.ts        boxes and relationships
//   labels.ts      relationship labels
// ============================================================================

import { parseErDiagram } from './parser.js'
import type { RenderConfig, DiagramType } from '../../core/types.js'
import { sourceLines } from '../../core/source-lines.js'
import type { Picture } from '../../core/picture.js'
import { LineCanvas } from '../../core/line-canvas.js'
import { drawBoxes, drawRelationship } from './draw.js'
import type { LabelDrawer } from './labels.js'
import { canvasSize } from './layout.js'
import { planWithLabelRoom } from './widths.js'
import { drawSelfLoops, isSelfRelationship } from './self-loops.js'

/**
 * Render a Mermaid ER diagram to ASCII/Unicode text.
 *
 * Pipeline: parse → rows and x → routes → y → draw boxes → draw
 * relationships → draw labels → string.
 */
function renderErAscii(text: string, config: RenderConfig): Picture {
  const lines = sourceLines(text)
  const diagram = parseErDiagram(lines)

  if (diagram.entities.length === 0) return []

  const { layout, routes } = planWithLabelRoom(diagram)

  const { width, height } = canvasSize(layout, routes.detours, routes.gapLanes)
  const canvas = new LineCanvas(width, height)
  drawBoxes(canvas, layout, config.useAscii)

  const labels: LabelDrawer[] = []
  for (const rel of diagram.relationships) {
    if (isSelfRelationship(rel) || !layout.placed.has(rel.entity1) || !layout.placed.has(rel.entity2)) continue
    canvas.startGroup()
    const label = drawRelationship(canvas, layout, routes, rel, config.useAscii)
    if (label) labels.push(label)
  }
  canvas.flush()
  labels.push(...drawSelfLoops(canvas, layout, config.useAscii))
  for (const draw of labels) draw()

  return canvas.toPicture()
}

export const erType = {
  kind: 'er',
  name: 'erDiagram',
  header: /^erDiagram$/i,
  render: renderErAscii,
} as const satisfies DiagramType
