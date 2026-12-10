// ============================================================================
// Class diagram cardinalities
//
// A cardinality ("1", "0..*") stands right of the line, one space away, on the
// row next to the box it belongs to: the first row below the source for the
// "from" end, the marker row at the target for the "to" end. Lines that leave
// one box through a shared trunk show an equal value once on the trunk; else
// each value stands on its own branch: "from" values just below the split,
// "to" values just above the row where the lines join. The room for that is
// reserved in the layout (reach, gap rows), drawing only writes.
// ============================================================================

import type { DrawContext } from './draw-context.js'
import { edgeRows } from './lanes.js'
import { exitRow } from './side-return.js'
import { rightDockAnchor, rightExitAnchor } from './side-return-right.js'
import type { DrawnRoute } from './route.js'
import type { ClassDiagram, ClassRelationship } from './types.js'

type End = 'from' | 'to'
type Direction = 'down' | 'up' | 'same'

const ENDS: End[] = ['from', 'to']

function cardinalityOf(rel: ClassRelationship, end: End): string | undefined {
  return end === 'from' ? rel.fromCardinality : rel.toCardinality
}

/** The box a relationship end sits on. */
function boxOf(rel: ClassRelationship, end: End): string {
  return end === 'from' ? rel.from : rel.to
}

/** Which way a line runs, from the levels of its boxes. */
function directionOf(levelOf: Map<string, number>, rel: ClassRelationship): Direction {
  const fromLevel = levelOf.get(rel.from)!
  const toLevel = levelOf.get(rel.to)!
  if (fromLevel < toLevel) return 'down'
  return fromLevel > toLevel ? 'up' : 'same'
}

/** Ends that share a trunk need their own spots unless all have the same value. */
function needsBranches(rels: ClassRelationship[], end: End): boolean {
  const values = rels.map(rel => cardinalityOf(rel, end))
  return rels.length > 1 && values.some(value => value === undefined || value !== values[0])
}

function groupBy<T>(items: T[], key: (item: T, index: number) => string): T[][] {
  const groups = new Map<string, T[]>()
  items.forEach((item, index) => {
    const k = key(item, index)
    const group = groups.get(k)
    if (group) group.push(item)
    else groups.set(k, [item])
  })
  return [...groups.values()]
}

// --- Layout: reserved room ---

/**
 * Per box: columns right of its centre line that cardinalities need (the
 * space and the text), so the next box does not cut into them.
 */
export function cardinalityReach(diagram: ClassDiagram): Map<string, number> {
  const reach = new Map<string, number>()
  for (const rel of diagram.relationships) {
    for (const end of ENDS) {
      const text = cardinalityOf(rel, end)
      if (text) reach.set(boxOf(rel, end), Math.max(reach.get(boxOf(rel, end)) ?? 0, text.length + 1))
    }
  }
  return reach
}

/**
 * Rows a gap needs for the cardinalities of one relationship on branches,
 * so that a plain line row stays between a "from" value (next to the source
 * or the split) and a "to" value (next to the marker or the join). The bend
 * lies in the middle of the gap, so the numbers follow from that.
 */
function branchRows(end: End, dir: Direction, rel: ClassRelationship): number {
  const other = cardinalityOf(rel, end === 'from' ? 'to' : 'from') !== undefined
  if (end === 'from') return dir === 'down' ? (other ? 3 : 1) : (other ? 4 : 2)
  if (!other) return 0
  return dir === 'down' ? 4 : 3
}

/**
 * Extra rows per gap (the one `gapOf` names) for cardinalities on branches.
 */
export function cardinalityGapExtras(
  diagram: ClassDiagram,
  levelOf: Map<string, number>,
  gapOf: (rel: ClassRelationship) => number,
): Map<number, number> {
  const extra = new Map<number, number>()
  const items = diagram.relationships
    .map(rel => ({ rel, dir: directionOf(levelOf, rel) }))
    .filter(item => item.dir !== 'same')
  for (const end of ENDS) {
    for (const group of groupBy(items, item => `${boxOf(item.rel, end)}|${item.dir}`)) {
      if (!needsBranches(group.map(item => item.rel), end)) continue
      for (const { rel, dir } of group) {
        if (!cardinalityOf(rel, end)) continue
        extra.set(gapOf(rel), Math.max(extra.get(gapOf(rel)) ?? 0, branchRows(end, dir, rel)))
      }
    }
  }
  return extra
}

// --- Drawing ---

interface Spot {
  x: number
  y: number
  text: string
}

/** A drawn route with the way it runs. */
interface Run {
  d: DrawnRoute
  dir: Direction
}

/** Row next to the box at an end of the line, and the column of the line there. */
function anchorOf({ d, dir }: Run, end: End): { x: number; y: number } {
  const r = d.route
  if (dir === 'same') return end === 'from' ? { x: r.fromCX, y: edgeRows(r).from } : { x: r.toCX, y: edgeRows(r).to }
  if (end === 'from' && r.sideBelow) return { x: r.fromCX, y: r.fromBY + 1 }
  if (end === 'from' && r.sideRight !== undefined) return rightExitAnchor(r)
  if (end === 'from' && r.sideReturn !== undefined) return { x: r.fromP.x - 3, y: exitRow(r) - 1 }
  if (end === 'from') return { x: r.fromCX, y: dir === 'up' ? r.fromP.y - 1 : r.fromBY + 1 }
  if (r.sideRight !== undefined) return rightDockAnchor(r)
  return { x: r.toCX, y: dir === 'up' ? r.toBY + 1 : r.toTY - 1 }
}

/**
 * Where an end stands on its own branch: a "from" value just after the
 * split, a "to" value on the last vertical piece before the lines join. A
 * line that detours joins at the marker row, so its own piece is the one.
 */
function branchOf(run: Run, end: End): { x: number; y: number } {
  const { d, dir } = run
  const shape = d.shape!
  const towardTarget = dir === 'down' ? 1 : -1
  if (end === 'from') return { x: shape.targetPiece.x, y: shape.bendY + towardTarget }
  if (shape.targetPiece.x !== d.route.toCX) return { x: shape.targetPiece.x, y: dir === 'down' ? shape.targetPiece.hi : shape.targetPiece.lo }
  return { x: shape.sourcePiece.x, y: shape.bendY - towardTarget }
}

/** Where a shared end shows its cardinality: once on the trunk, or on each branch. */
function spotsOfGroup(group: Run[], end: End): Spot[] {
  const withText = group.filter(run => cardinalityOf(run.d.route.rel, end))
  const textOf = (run: Run) => cardinalityOf(run.d.route.rel, end)!
  if (!needsBranches(group.map(run => run.d.route.rel), end)) {
    return withText.slice(0, 1).map(run => ({ ...anchorOf(run, end), text: textOf(run) }))
  }
  return withText.map(run => ({ ...branchOf(run, end), text: textOf(run) }))
}

/** Routes that share the same end (box, direction, column) go into one group; lines on one level stand alone. */
function sharedEndGroups(runs: Run[], end: End): Run[][] {
  return groupBy(runs, (run, index) => {
    if (run.dir === 'same') return `alone${index}`
    return `${boxOf(run.d.route.rel, end)}|${run.dir}|${anchorOf(run, end).x}`
  })
}

/** Write a cardinality right of the line, or left of it if the right is taken. */
function writeSpot(ctx: DrawContext, spot: Spot): void {
  const { canvas } = ctx
  const right = spot.x + 2
  const left = spot.x - 1 - spot.text.length
  const x = [right, left].find(at => at >= 0 && canvas.areaFree(at, spot.y, spot.text.length, 1, 1))
  if (x === undefined) return
  canvas.grow(x + spot.text.length, spot.y + 1)
  canvas.startGroup()
  for (let i = 0; i < spot.text.length; i++) canvas.set(x + i, spot.y, spot.text[i]!, 'text')
  canvas.flush()
}

/** Draw the cardinalities of all drawn relationships. Call before the labels. */
export function drawCardinalities(ctx: DrawContext, drawn: DrawnRoute[]): void {
  const runs = drawn.map(d => ({ d, dir: directionOf(ctx.layout.levelOf, d.route.rel) }))
  for (const end of ENDS) {
    for (const group of sharedEndGroups(runs, end)) {
      for (const spot of spotsOfGroup(group, end)) writeSpot(ctx, spot)
    }
  }
}
