// ============================================================================
// Class diagram lines between boxes of the same level
//
// Such a line leaves its source on one side of the level and returns to the
// target on the same side, with a sideways piece in a row of its own (a lane).
// Two or more lines between the same pair of boxes take turns: the first runs
// above the boxes, the second below, the third above again one row further
// out, and so on. A single line runs below. The rows the lanes need above and
// below a level are reserved in the layout; drawing only follows the plan.
// ============================================================================

import type { DrawContext } from './draw-context.js'
import { getTipShape } from './markers.js'
import { putMarker, type Route } from './route.js'
import type { ClassDiagram, ClassRelationship } from './types.js'

export interface Lane {
  side: 'above' | 'below'
  /** 0 = nearest to the boxes. */
  slot: number
}

/** Rows to keep free above and below the boxes of one level. */
export interface LaneReserve {
  above: number
  below: number
}

export const NO_RESERVE: LaneReserve = { above: 0, below: 0 }

/** Rows from the box edge to the first lane: the vertical pieces, then the lane itself. */
const EDGE_ROWS = 2

function pairKey(rel: ClassRelationship): string {
  return [rel.from, rel.to].sort().join('|')
}

/** The lane of every line between boxes of one level. */
export function planLanes(diagram: ClassDiagram, levelOf: Map<string, number>): Map<ClassRelationship, Lane> {
  const sameLevel = diagram.relationships.filter(rel => levelOf.get(rel.from) === levelOf.get(rel.to))
  const lanes = new Map<ClassRelationship, Lane>()
  const total = new Map<string, number>()
  for (const rel of sameLevel) total.set(pairKey(rel), (total.get(pairKey(rel)) ?? 0) + 1)
  const taken = new Map<string, number>()
  for (const rel of sameLevel) {
    const pair = pairKey(rel)
    const index = taken.get(pair) ?? 0
    taken.set(pair, index + 1)
    const alone = total.get(pair) === 1
    const side = !alone && index % 2 === 0 ? 'above' : 'below'
    lanes.set(rel, { side, slot: alone ? 0 : Math.floor(index / 2) })
  }
  return lanes
}

/** Rows each level has to keep free for its lanes, by level. */
export function laneReserves(levelOf: Map<string, number>, lanes: Map<ClassRelationship, Lane>): Map<number, LaneReserve> {
  const reserves = new Map<number, LaneReserve>()
  for (const [rel, lane] of lanes) {
    const level = levelOf.get(rel.from)!
    const reserve = reserves.get(level) ?? { ...NO_RESERVE }
    reserve[lane.side] = Math.max(reserve[lane.side], lane.slot + EDGE_ROWS)
    reserves.set(level, reserve)
  }
  return reserves
}

const isAbove = (r: Route) => r.lane!.side === 'above'

/** Rows next to the source and the target box, where the vertical pieces and markers are. */
export function edgeRows(r: Route): { from: number; to: number } {
  return isAbove(r) ? { from: r.fromP.y - 1, to: r.toP.y - 1 } : { from: r.fromBY + 1, to: r.toBY + 1 }
}

/** Row of the sideways piece. */
export function laneRow(r: Route): number {
  const { slot } = r.lane!
  return isAbove(r) ? Math.min(r.fromP.y, r.toP.y) - EDGE_ROWS - slot : Math.max(r.fromBY, r.toBY) + EDGE_ROWS + slot
}

/** Vertical piece from the box edge row to the lane row, both included. */
function drawVertical(ctx: DrawContext, r: Route, x: number, edgeRow: number, row: number): void {
  for (let y = Math.min(edgeRow, row); y <= Math.max(edgeRow, row); y++) ctx.canvas.set(x, y, r.lineV, 'line')
}

/** Corners of the sideways piece; the line comes from the boxes at both ends. */
function drawLaneCorners(ctx: DrawContext, r: Route, row: number): void {
  if (ctx.useAscii || r.fromCX === r.toCX) return
  const goesRight = r.fromCX < r.toCX
  const corners = isAbove(r)
    ? { start: goesRight ? '┌' : '┐', end: goesRight ? '┐' : '┌' }
    : { start: goesRight ? '└' : '┘', end: goesRight ? '┘' : '└' }
  ctx.canvas.set(r.fromCX, row, corners.start, 'corner')
  ctx.canvas.set(r.toCX, row, corners.end, 'corner')
}

/** Markers sit on the vertical pieces: the line leaves the source and enters the target on the lane's side. */
function drawLaneMarkers(ctx: DrawContext, r: Route): void {
  const rows = edgeRows(r)
  const tip = isAbove(r) ? 'down' : 'up'
  for (const { type, at } of r.marker.ends) {
    const shape = getTipShape(type, ctx.useAscii, tip)
    if (at === 'from') putMarker(ctx, r.fromCX, rows.from, shape)
    if (at === 'to') putMarker(ctx, r.toCX, rows.to, shape)
  }
}

/** A line between boxes of one level: out of the source, sideways in its lane, into the target. */
export function drawSameLevelRoute(ctx: DrawContext, r: Route): void {
  const row = laneRow(r)
  const rows = edgeRows(r)
  drawVertical(ctx, r, r.fromCX, rows.from, row)
  for (let x = Math.min(r.fromCX, r.toCX); x <= Math.max(r.fromCX, r.toCX); x++) ctx.canvas.set(x, row, r.lineH, 'line')
  drawVertical(ctx, r, r.toCX, rows.to, row)
  drawLaneCorners(ctx, r, row)
  drawLaneMarkers(ctx, r)
}
