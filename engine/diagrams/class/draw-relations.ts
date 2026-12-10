// ============================================================================
// Class diagram relationship lines
//
// One function per routing case: target below the source (straight or with a
// detour around boxes in the way), target above. Lines on the same level are
// in lanes.ts, labeled lines with ports of their own in own-line.ts.
// Corners and markers are drawn here; labels live in draw-labels.ts.
// Later characters overwrite earlier ones, so the drawing order matters.
// ============================================================================

import type { DrawContext } from './draw-context.js'
import { findClearColumn } from './draw-context.js'
import { buildRoute, drawDownMarkers, drawSidewaysRow, drawUpMarkers, type DrawnRoute, type Route, type RouteShape } from './route.js'
import { drawOwnRoute } from './own-line.js'
import { drawSideReturnRoute } from './side-return.js'
import { drawRightReturnRoute } from './side-return-right.js'
import { drawSameLevelRoute } from './lanes.js'
import { drawRelationLabel } from './draw-labels.js'
import { drawCardinalities } from './cardinality.js'
import { drawSelfLoops, isSelfRelationship } from './self-loops.js'

/** Draw all relationship lines with their markers, then cardinalities and labels. */
export function drawRelations(ctx: DrawContext): void {
  const { canvas, layout, diagram } = ctx
  const drawn: DrawnRoute[] = []
  for (const rel of diagram.relationships) {
    if (isSelfRelationship(rel)) continue
    const fromP = layout.placed.get(rel.from)
    const toP = layout.placed.get(rel.to)
    if (!fromP || !toP) continue
    canvas.startGroup()

    const route = buildRoute(ctx, rel, fromP, toP)
    drawn.push({ route, shape: drawRoute(ctx, route) })
    canvas.flush()
  }
  drawCardinalities(ctx, drawn)
  // Labels last, so no later line runs through an earlier label
  for (const entry of drawn) {
    if (entry.route.rel.label) drawRelationLabel(ctx, entry, drawn)
  }
  drawSelfLoops(ctx)
}

/**
 * Manhattan routing with collision avoidance.
 * Target below source: vertical, horizontal if needed, vertical.
 * Target above source: the same, upward.
 * Same level: a detour above or below both boxes (lanes.ts).
 * With ports of their own (down or up): see own-line.ts.
 * Returns the shape drawn, undefined for lines on one level.
 */
function drawRoute(ctx: DrawContext, r: Route): RouteShape | undefined {
  if (r.fromBY < r.toTY) return r.own ? drawOwnRoute(ctx, r) : drawDownRoute(ctx, r)
  if (r.toBY < r.fromP.y) return r.own ? drawOwnRoute(ctx, r) : r.sideRight !== undefined ? drawRightReturnRoute(ctx, r) : r.sideReturn !== undefined ? drawSideReturnRoute(ctx, r) : drawUpRoute(ctx, r)
  drawSameLevelRoute(ctx, r)
  return undefined
}

// --- Target below source ---

function drawDownRoute(ctx: DrawContext, r: Route): RouteShape {
  // Find a clear vertical column for the ENTIRE path from source to target
  const routeX = findClearColumn(ctx, r.skip ? r.toCX : r.fromCX, r.fromBY + 1, r.toTY - 1, r.excludeIds)

  // Expand canvas if needed to accommodate routing column
  if (routeX >= ctx.layout.width) {
    ctx.canvas.grow(routeX + 2, ctx.layout.height)
  }

  const shape = routeX !== r.fromCX ? drawDetourDown(ctx, r, routeX) : drawMidpointDown(ctx, r)

  drawDownMarkers(ctx, r)
  return shape
}

/**
 * COLLISION CASE: route around intermediate boxes.
 * Path: source center → horizontal to routeX → vertical to entry → horizontal to target center
 */
function drawDetourDown(ctx: DrawContext, r: Route, routeX: number): RouteShape {
  const { canvas, useAscii } = ctx
  const exitY = r.fromBY + 1
  const entryY = entryRowDown(r)

  // 1. Horizontal from source center to route column
  for (let x = Math.min(r.fromCX, routeX); x <= Math.max(r.fromCX, routeX); x++) {
    canvas.set(x, exitY, r.lineH, 'line')
  }
  if (!useAscii && exitY < canvas.height) {
    if (r.fromCX < routeX) {
      canvas.set(r.fromCX, exitY, '└', 'corner')
      canvas.set(routeX, exitY, '┐', 'corner')
    } else {
      canvas.set(r.fromCX, exitY, '┘', 'corner')
      canvas.set(routeX, exitY, '┌', 'corner')
    }
  }

  // 2. Vertical at routeX from exit to entry
  for (let y = exitY + 1; y <= entryY; y++) {
    canvas.set(routeX, y, r.lineV, 'line')
  }

  // 3. Horizontal from routeX to target center at entry, the marker follows right below
  if (routeX !== r.toCX) drawEntryRow(ctx, r, routeX, entryY)
  return {
    sourcePiece: { x: r.fromCX, lo: exitY + 1, hi: exitY },
    targetPiece: { x: routeX, lo: exitY + 1, hi: entryY - 1 },
    bendY: exitY,
    spanFrom: r.fromCX,
    spanTo: routeX,
  }
}

/** Row where a detour reaches the target column: a line on an own port comes down into its marker, not sideways into it. */
function entryRowDown(r: Route): number {
  return r.skip ? r.toTY - 2 : r.toTY - 1
}

/** Horizontal from the route column to the target center, with its corners. */
function drawEntryRow(ctx: DrawContext, r: Route, routeX: number, entryY: number): void {
  const { canvas, useAscii } = ctx
  for (let x = Math.min(routeX, r.toCX); x <= Math.max(routeX, r.toCX); x++) {
    canvas.set(x, entryY, r.lineH, 'line')
  }
  if (!useAscii && entryY < canvas.height) {
    if (routeX < r.toCX) {
      canvas.set(routeX, entryY, '└', 'corner')
      canvas.set(r.toCX, entryY, '┐', 'corner')
    } else {
      canvas.set(routeX, entryY, '┘', 'corner')
      canvas.set(r.toCX, entryY, '┌', 'corner')
    }
  }
}

/**
 * NO COLLISION CASE: midpoint-based routing.
 * Path: source center → vertical to midY → horizontal at midY → vertical to target
 */
function drawMidpointDown(ctx: DrawContext, r: Route): RouteShape {
  const { canvas, useAscii } = ctx
  const midY = r.bendY!

  // 1. Vertical from source bottom to midY
  for (let y = r.fromBY + 1; y <= midY; y++) {
    canvas.set(r.fromCX, y, r.lineV, 'line')
  }

  // 2. Horizontal from fromCX to toCX at midY (if needed)
  if (r.fromCX !== r.toCX && midY < canvas.height) {
    for (let x = Math.min(r.fromCX, r.toCX); x <= Math.max(r.fromCX, r.toCX); x++) {
      canvas.set(x, midY, r.lineH, 'line')
    }
    if (!useAscii) {
      canvas.set(r.fromCX, midY, r.fromCX < r.toCX ? '└' : '┘', 'corner')
      canvas.set(r.toCX, midY, r.fromCX < r.toCX ? '┐' : '┌', 'corner')
    }
  }

  // 3. Vertical from midY to target top
  for (let y = midY + 1; y < r.toTY; y++) {
    canvas.set(r.toCX, y, r.lineV, 'line')
  }
  return {
    sourcePiece: { x: r.fromCX, lo: r.fromBY + 1, hi: midY - 1 },
    targetPiece: { x: r.toCX, lo: midY + 1, hi: r.toTY - 1 },
    bendY: midY,
    spanFrom: r.fromCX,
    spanTo: r.toCX,
  }
}

// --- Target above source ---

/** Draw upward from source top to target bottom, around boxes in the way. */
function drawUpRoute(ctx: DrawContext, r: Route): RouteShape {
  const routeX = findClearColumn(ctx, r.fromCX, r.toBY + 1, r.fromP.y - 1, r.excludeIds)
  if (routeX >= ctx.layout.width) ctx.canvas.grow(routeX + 2, ctx.layout.height)

  const shape = routeX !== r.fromCX ? drawDetourUp(ctx, r, routeX) : drawMidpointUp(ctx, r)
  drawUpMarkers(ctx, r)
  return shape
}

/**
 * COLLISION CASE, upward: source top → sideways to routeX → up to entry → sideways to target center.
 * Mirror image of drawDetourDown.
 */
function drawDetourUp(ctx: DrawContext, r: Route, routeX: number): RouteShape {
  const exitY = r.spareRow ?? r.fromP.y - 1
  const entryY = entryRowUp(r)
  for (let y = r.fromP.y - 1; y > exitY; y--) ctx.canvas.set(r.fromCX, y, r.lineV, 'line')
  drawSidewaysRow(ctx, r, r.fromCX, routeX, exitY)
  for (let y = exitY - 1; y >= entryY; y--) ctx.canvas.set(routeX, y, r.lineV, 'line')
  if (routeX !== r.toCX) drawSidewaysRow(ctx, r, routeX, r.toCX, entryY)
  return {
    sourcePiece: { x: r.fromCX, lo: exitY + 1, hi: exitY },
    targetPiece: { x: routeX, lo: entryY + 1, hi: exitY - 1 },
    bendY: exitY,
    spanFrom: r.fromCX,
    spanTo: routeX,
  }
}

/** Row where an upward detour reaches the target column (mirror image of entryRowDown). */
function entryRowUp(r: Route): number {
  return r.skip ? r.toBY + 2 : r.toBY + 1
}

/** Straight up from the source, sideways at the bend row, up to the target. */
function drawMidpointUp(ctx: DrawContext, r: Route): RouteShape {
  const { canvas, useAscii } = ctx
  const fromTY = r.fromP.y
  const midY = r.bendY!

  for (let y = fromTY - 1; y >= midY; y--) {
    canvas.set(r.fromCX, y, r.lineV, 'line')
  }

  if (r.fromCX !== r.toCX) {
    for (let x = Math.min(r.fromCX, r.toCX); x <= Math.max(r.fromCX, r.toCX); x++) {
      canvas.set(x, midY, r.lineH, 'line')
    }
    if (!useAscii && midY >= 0 && midY < ctx.layout.height) {
      canvas.set(r.fromCX, midY, r.fromCX < r.toCX ? '┌' : '┐', 'corner')
      canvas.set(r.toCX, midY, r.fromCX < r.toCX ? '┘' : '└', 'corner')
    }
  }

  for (let y = midY - 1; y > r.toBY; y--) {
    canvas.set(r.toCX, y, r.lineV, 'line')
  }

  return {
    sourcePiece: { x: r.fromCX, lo: midY + 1, hi: fromTY - 1 },
    targetPiece: { x: r.toCX, lo: r.toBY + 1, hi: midY - 1 },
    bendY: midY,
    spanFrom: r.fromCX,
    spanTo: r.toCX,
  }
}
