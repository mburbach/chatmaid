// ============================================================================
// ASCII renderer — class diagrams
//
// Renders classDiagram text to ASCII/Unicode art.
// Each class is a multi-compartment box (header | attributes | methods).
// Relationships are drawn as lines between classes with UML markers.
//
// Layout: level-based top-down. "From" classes are placed above "to" classes
// for all relationship types, matching ELK/mermaid.com behavior.
// Relationship lines use simple Manhattan routing (vertical + horizontal).
// The steps live in layout.ts (where) and draw.ts (how).
// ============================================================================

import { parseClassDiagram } from './parser.js'
import { writeHierarchyTowardMarker } from './write-toward-marker.js'
import type { RenderConfig, DiagramType } from '../../core/types.js'
import { sourceLines } from '../../core/source-lines.js'
import type { Picture } from '../../core/picture.js'
import { computeClassLayout } from './layout.js'
import { drawClassDiagram } from './draw.js'

/**
 * Render a Mermaid class diagram to ASCII/Unicode text.
 *
 * Pipeline: parse → normalise direction → layout (levels + positions) → draw boxes and relationships → picture.
 */
function renderClassAscii(text: string, config: RenderConfig): Picture {
  const lines = sourceLines(text)
  const diagram = writeHierarchyTowardMarker(parseClassDiagram(lines))
  if (diagram.classes.length === 0) return []

  const layout = computeClassLayout(diagram)
  return drawClassDiagram(diagram, layout, config.useAscii)
}

export const classType = {
  kind: 'class',
  name: 'classDiagram',
  header: /^classDiagram$/i,
  render: renderClassAscii,
} as const satisfies DiagramType
