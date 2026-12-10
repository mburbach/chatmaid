// ============================================================================
// Class diagram route geometry
//
// The numbers every route case needs for one relationship: connection points
// on both boxes, the line characters and the marker. Also the helper that
// writes a marker character onto the canvas.
// ============================================================================

import type { ClassRelationship } from './types.js'
import type { DrawContext } from './draw-context.js'
import type { PlacedClass } from './layout.js'
import { centerX } from './layout.js'
import type { Lane } from './lanes.js'
import { belowColumn, belowRow } from './side-return-below.js'
import { getRelMarker, getTipShape, type RelMarker } from './markers.js'
import type { OwnRow } from './ports.js'

export interface Route {
  rel: ClassRelationship
  fromP: PlacedClass
  toP: PlacedClass
  marker: RelMarker
  lineH: string
  lineV: string
  /** Source and target boxes are excluded from collision detection. */
  excludeIds: Set<string>
  /** Connection points: center-bottom of source, center-top of target. */
  fromCX: number
  fromBY: number
  toCX: number
  toTY: number
  /** Bottom row of the target box. */
  toBY: number
  /** Row where the line turns sideways; undefined if source and target share a level. */
  bendY: number | undefined
  /** Row slot of a line with ports of its own (see ports.ts). */
  own: OwnRow | undefined
  /** Row where an upward line leaves sideways through a gap with own lines (undefined: right above the box). */
  spareRow: number | undefined
  /** The line skips levels and enters the target on a port of its own, so it runs down in that column. */
  skip: boolean
  /** The line is one of a two-way pair over several levels (two-way-skip.ts). */
  twoWay: boolean
  /** A two-way line on a port left of the trunk: its label stands left of it. */
  leftOfBoxes: boolean
  /** Column of the vertical piece of a line back that leaves its source at the left wall (see side-return.ts). */
  sideReturn: number | undefined
  /** Column of the vertical piece of a line back that runs right of the boxes (see side-return-right.ts). */
  sideRight: number | undefined
  /** A line back that docks at the left wall of its target instead of below it (see side-return.ts). */
  sideDocked: boolean
  /** Place of a line back among several that enter the same target from below, from the inside (see side-return.ts). */
  sideEntry: { rank: number; count: number } | undefined
  /** A line back that leaves the bottom of its source (see side-return-below.ts). */
  sideBelow: boolean
  /** Row of the run under the level of a line back that leaves the bottom of its source. */
  belowRow: number | undefined
  /** Lane of a line between boxes of one level (see lanes.ts). */
  lane: Lane | undefined
}

/** In a gap with own lines the shared bend row lies this far above the target box: one row, then the marker row. */
const OWN_ROWS_BELOW_BEND = 2
/** A gap crossed by an upward line keeps one more row free between the bend row and the marker row. */
const SPARE_ROW = 1

/**
 * Row of the sideways piece: the middle of the gap between the whole level
 * above the target and the target's level (below the target when it is above
 * the source). All lines between the same two levels share this row. Rows a
 * level keeps free for lines between its own boxes do not count as gap. A gap
 * with own lines puts the shared row just above the marker row instead, so
 * the own rows fit above it.
 */
function bendRow(ctx: DrawContext, route: Omit<Route, 'bendY'>): number | undefined {
  const { levelOf, levelBands, ports } = ctx.layout
  const fromLevel = levelOf.get(route.rel.from)!
  const toLevel = levelOf.get(route.rel.to)!
  if (fromLevel < toLevel) {
    const above = levelBands.slice(fromLevel, toLevel).reverse().find(band => band !== undefined)!
    const end = route.toTY - levelBands[toLevel]!.reserve.above
    if (ports.ownGaps.has(toLevel - 1)) return end - OWN_ROWS_BELOW_BEND - (ports.spareGaps.has(toLevel - 1) ? SPARE_ROW : 0)
    const start = above.bottom + above.reserve.below
    return start + Math.floor((end - start) / 2)
  }
  if (toLevel < fromLevel) {
    const below = levelBands.slice(toLevel + 1, fromLevel + 1).find(band => band !== undefined)!
    const start = route.toBY + levelBands[toLevel]!.reserve.below
    const end = below.top - below.reserve.above
    if (route.own && ports.ownGaps.has(toLevel)) return end - OWN_ROWS_BELOW_BEND - (ports.spareGaps.has(toLevel) ? SPARE_ROW : 0)
    if (ports.spareGaps.has(levelBands.indexOf(below) - 1)) return end - 1 - SPARE_ROW
    return start + Math.floor((end - start) / 2)
  }
  return undefined
}

/** A vertical stretch of a line: column x, rows lo..hi (empty if lo > hi). */
export interface Piece {
  x: number
  lo: number
  hi: number
}

/** What drawing a route actually put on the canvas, for label placement. */
export interface RouteShape {
  /** Vertical piece leaving the source and the one that ends at the target. */
  sourcePiece: Piece
  targetPiece: Piece
  /** Row of the sideways piece and the columns it spans (equal: the line is straight). */
  bendY: number
  spanFrom: number
  spanTo: number
}

/** A route with the shape it was drawn in (undefined for lines on one level). */
export interface DrawnRoute {
  route: Route
  shape: RouteShape | undefined
  /** First row of the label once it is drawn. */
  labelY?: number
}

export function buildRoute(ctx: DrawContext, rel: ClassRelationship, fromP: PlacedClass, toP: PlacedClass): Route {
  const marker = getRelMarker(rel)
  const dashed = marker.dashed
  const ascii = ctx.useAscii
  const { ports, lanes } = ctx.layout
  const route = {
    rel,
    fromP,
    toP,
    marker,
    lineH: dashed ? (ascii ? '.' : '╌') : (ascii ? '-' : '─'),
    lineV: dashed ? (ascii ? ':' : '┊') : (ascii ? '|' : '│'),
    excludeIds: new Set([rel.from, rel.to]),
    fromCX: ports.sideBelow.has(rel) ? belowColumn(ctx, rel, fromP) : ports.fromX.get(rel) ?? centerX(fromP),
    fromBY: fromP.y + fromP.height - 1,
    toCX: ports.toX.get(rel) ?? centerX(toP),
    toTY: toP.y,
    toBY: toP.y + toP.height - 1,
    own: ports.own.get(rel),
    skip: ports.skip.has(rel),
    twoWay: ports.twoWay.has(rel),
    leftOfBoxes: ports.twoWayLeft.has(rel),
    sideReturn: ports.sideReturn.get(rel),
    sideRight: ports.sideRight.get(rel),
    sideDocked: ports.sideDocked.has(rel),
    sideEntry: ports.sideEntry.get(rel),
    sideBelow: ports.sideBelow.has(rel),
    belowRow: ports.sideBelow.has(rel) ? belowRow(ctx, rel) : undefined,
    lane: lanes.get(rel),
    spareRow: ports.spareGaps.has(ctx.layout.levelOf.get(rel.from)! - 1) ? fromP.y - ctx.layout.levelBands[ctx.layout.levelOf.get(rel.from)!]!.reserve.above - 1 - SPARE_ROW : undefined,
  }
  return { ...route, bendY: bendRow(ctx, route) }
}

/** Write a marker centered on x at row y. */
export function putMarker(ctx: DrawContext, x: number, y: number, markerChar: string): void {
  for (let i = 0; i < markerChar.length; i++) {
    ctx.canvas.set(x - Math.floor(markerChar.length / 2) + i, y, markerChar[i]!, 'arrow')
  }
}

/** Markers of a line that leaves its source upward: the source is below, the target above. */
export function drawUpMarkers(ctx: DrawContext, r: Route): void {
  for (const { type, at } of r.marker.ends) {
    if (at === 'from') putMarker(ctx, r.fromCX, r.fromP.y - 1, getTipShape(type, ctx.useAscii, 'down'))
    if (at === 'to') putMarker(ctx, r.toCX, r.toBY + 1, getTipShape(type, ctx.useAscii, 'up'))
  }
}

/** Markers of a line that runs down out of its source and into its target. */
export function drawDownMarkers(ctx: DrawContext, r: Route): void {
  for (const { type, at } of r.marker.ends) {
    if (at === 'to') ctx.canvas.set(r.toCX, r.toTY - 1, getTipShape(type, ctx.useAscii, 'down'), 'arrow')
    if (at === 'from') ctx.canvas.set(r.fromCX, r.fromBY + 1, getTipShape(type, ctx.useAscii, 'up'), 'arrow')
  }
}

/** Horizontal piece of an upward detour: the line comes from below at x1 and leaves upward at x2. */
export function drawSidewaysRow(ctx: DrawContext, r: Route, x1: number, x2: number, y: number): void {
  const { canvas, useAscii } = ctx
  for (let x = Math.min(x1, x2); x <= Math.max(x1, x2); x++) canvas.set(x, y, r.lineH, 'line')
  if (useAscii || y >= canvas.height) return
  const goesRight = x1 < x2
  canvas.set(x1, y, goesRight ? '┌' : '┐', 'corner')
  canvas.set(x2, y, goesRight ? '┘' : '└', 'corner')
}
