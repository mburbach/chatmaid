// ============================================================================
// ER diagrams — relationships of an entity to itself
//
// Each one is a loop on the right side of the box (geometry in
// core/self-loops.ts): out of the wall on an upper row, back into it on a
// lower row. The cardinality of the first entity stands on the upper row, that
// of the second on the lower, both as the markers of a horizontal relationship
// right of a box. The layout reserves height and width (see layout.ts),
// drawing only writes.
// ============================================================================

import type { ErDiagram, ErRelationship } from './types.js'
import { splitLines } from '../../core/multiline-draw.js'
import type { LineCanvas } from '../../core/line-canvas.js'
import { drawLoopLabel, drawLoopLines, loopStroke, planSelfLoops, type LoopPlan, type LoopSpec } from '../../core/self-loops.js'
import { getCrowsFootChars } from './crows-foot.js'
import type { PlacedEntity, PlacedLayout } from './layout.js'
import type { LabelDrawer } from './labels.js'

/** The loops of one entity, innermost first. */
export interface BoxLoops {
  rels: ErRelationship[]
  plan: LoopPlan
}

export const isSelfRelationship = (rel: ErRelationship) => rel.entity1 === rel.entity2

/** Room from the wall to the vertical piece: two marker characters, a line character, the corner. */
const MARKER_REACH = 4

/** The diagram without its self relationships, and those by entity id. */
export function splitSelfRelationships(diagram: ErDiagram): { routed: ErDiagram; loops: Map<string, BoxLoops> } {
  const routed = { ...diagram, relationships: diagram.relationships.filter(rel => !isSelfRelationship(rel)) }
  const byEntity = new Map<string, ErRelationship[]>()
  for (const rel of diagram.relationships.filter(isSelfRelationship)) {
    byEntity.set(rel.entity1, [...(byEntity.get(rel.entity1) ?? []), rel])
  }
  const loops = new Map([...byEntity].map(([id, rels]) => [id, { rels, plan: planSelfLoops(rels.map(loopSpec)) }]))
  return { routed, loops }
}

function loopSpec(rel: ErRelationship): LoopSpec {
  return { labelLines: splitLines(rel.label), reach: MARKER_REACH }
}

/** First row of a box (counted from its top) where a horizontal relationship may leave the right wall: the first one inside, or the one below the loops. */
export function firstInteriorRow(box: { loops?: BoxLoops }): number {
  return box.loops ? box.loops.plan.height - 1 : 1
}

/** Draw the loops of all entities, then return the drawers of their labels. */
export function drawSelfLoops(canvas: LineCanvas, layout: PlacedLayout, useAscii: boolean): LabelDrawer[] {
  const labels: LabelDrawer[] = []
  for (const box of layout.placed.values()) {
    box.loops?.rels.forEach((rel, i) => labels.push(drawLoop(canvas, box, rel, i, useAscii)))
  }
  canvas.flush()
  return labels
}

function drawLoop(canvas: LineCanvas, box: PlacedEntity, rel: ErRelationship, index: number, useAscii: boolean): LabelDrawer {
  const shape = box.loops!.plan.shapes[index]!
  const wallX = box.x + box.width - 1
  canvas.startGroup()
  drawLoopLines(canvas, wallX, box.y, shape, loopStroke(!rel.identifying, useAscii))
  writeMarker(canvas, wallX + 1, box.y + shape.exit, getCrowsFootChars(rel.cardinality1, useAscii))
  writeMarker(canvas, wallX + 1, box.y + shape.entry, getCrowsFootChars(rel.cardinality2, useAscii))
  return () => drawLoopLabel(canvas, wallX, box.y, shape, splitLines(rel.label))
}

function writeMarker(canvas: LineCanvas, x: number, y: number, chars: string): void {
  for (let i = 0; i < chars.length; i++) canvas.set(x + i, y, chars[i]!, 'arrow')
}
