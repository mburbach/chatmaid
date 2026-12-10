// ============================================================================
// Direction of inheritance and realization lines
//
// `K <|.. H` and `H ..|> K` are the same relationship, so they are drawn the
// same: the line is turned to run towards its marker before layout and drawing.
// ============================================================================

import type { ClassDiagram, ClassRelationship } from './types.js'

/** A hierarchy line with its only marker at the from end (the parent written first). */
function writtenFromMarker(rel: ClassRelationship): boolean {
  const isHierarchical = rel.type === 'inheritance' || rel.type === 'realization'
  return isHierarchical && rel.markerAt === 'from' && !rel.farType && rel.from !== rel.to
}

function towardMarker(rel: ClassRelationship): ClassRelationship {
  if (!writtenFromMarker(rel)) return rel
  return { ...rel, from: rel.to, to: rel.from, markerAt: 'to', fromCardinality: rel.toCardinality, toCardinality: rel.fromCardinality }
}

/**
 * Turn every inheritance and realization line written from its marker end
 * (`Parent <|-- Child`) round, as if written towards it (`Child --|> Parent`).
 * Levels do not change: they already take the parent from the marker. Other
 * types are kept, as their levels follow the written direction.
 */
export function writeHierarchyTowardMarker(diagram: ClassDiagram): ClassDiagram {
  return { ...diagram, relationships: diagram.relationships.map(towardMarker) }
}
