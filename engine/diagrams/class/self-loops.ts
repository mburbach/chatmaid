// ============================================================================
// Class diagram relationships of a class to itself
//
// Each one is a loop on the right side of the box (geometry in
// core/self-loops.ts): out of the wall on an upper row, back into it on a
// lower row. The marker of the relationship type stands at the end it
// belongs to, pointing at the box. A cardinality stands on the line right
// after the marker, the "from" value on the upper row, the "to" value on the
// lower. The layout reserves height and width (see layout.ts), drawing only
// writes.
// ============================================================================

import { splitLines } from '../../core/multiline-draw.js'
import { drawLoopLabel, drawLoopLines, loopStroke, planSelfLoops, type LoopPlan, type LoopSpec } from '../../core/self-loops.js'
import type { DrawContext } from './draw-context.js'
import type { PlacedClass } from './layout.js'
import { getRelMarker, getTipShape } from './markers.js'
import type { ClassDiagram, ClassRelationship } from './types.js'

/** The loops of one class, innermost first. */
export interface BoxLoops {
  rels: ClassRelationship[]
  plan: LoopPlan
}

export const isSelfRelationship = (rel: ClassRelationship) => rel.from === rel.to

/** The diagram without its self relationships, and those by class id. */
export function splitSelfRelationships<D extends ClassDiagram>(diagram: D): { routed: D; loops: Map<string, BoxLoops> } {
  const routed = { ...diagram, relationships: diagram.relationships.filter(rel => !isSelfRelationship(rel)) }
  const byClass = new Map<string, ClassRelationship[]>()
  for (const rel of diagram.relationships.filter(isSelfRelationship)) {
    byClass.set(rel.from, [...(byClass.get(rel.from) ?? []), rel])
  }
  const loops = new Map([...byClass].map(([id, rels]) => [id, { rels, plan: planSelfLoops(rels.map(loopSpec)) }]))
  return { routed, loops }
}

/** Width of the longer cardinality, 0 without any. */
const cardinalityWidth = (rel: ClassRelationship) => Math.max(rel.fromCardinality?.length ?? 0, rel.toCardinality?.length ?? 0)

/**
 * Room from the wall to the vertical piece: marker, cardinality and one line
 * character after it (or just the marker), then the corner.
 */
function loopSpec(rel: ClassRelationship): LoopSpec {
  const width = cardinalityWidth(rel)
  return { labelLines: rel.label ? splitLines(rel.label) : [], reach: width > 0 ? width + 3 : 2 }
}

/** Draw the loops of all classes. */
export function drawSelfLoops(ctx: DrawContext): void {
  for (const box of ctx.layout.placed.values()) {
    box.loops?.rels.forEach((rel, i) => drawLoop(ctx, box, rel, i))
  }
}

function drawLoop(ctx: DrawContext, box: PlacedClass, rel: ClassRelationship, index: number): void {
  const { canvas, useAscii } = ctx
  const shape = box.loops!.plan.shapes[index]!
  const wallX = box.x + box.width - 1
  const dashed = getRelMarker(rel).dashed
  canvas.startGroup()
  drawLoopLines(canvas, wallX, box.y, shape, loopStroke(dashed, useAscii))
  if (!useAscii) openWall(ctx, wallX, box.y + shape.exit)
  for (const { type, at } of getRelMarker(rel).ends) {
    canvas.set(wallX + 1, box.y + (at === 'from' ? shape.exit : shape.entry), getTipShape(type, useAscii, 'left'), 'arrow')
  }
  canvas.flush()
  writeCardinality(ctx, wallX + 2, box.y + shape.exit, rel.fromCardinality)
  writeCardinality(ctx, wallX + 2, box.y + shape.entry, rel.toCardinality)
  if (rel.label) drawLoopLabel(canvas, wallX, box.y, shape, splitLines(rel.label))
}

/** The wall character where the loop leaves the box: │ becomes ├. */
function openWall(ctx: DrawContext, x: number, y: number): void {
  if (ctx.canvas.at(x, y) === '│') ctx.canvas.set(x, y, '├', 'junction')
}

function writeCardinality(ctx: DrawContext, x: number, y: number, text: string | undefined): void {
  if (text) ctx.canvas.writeLines(x, y, [text])
}
