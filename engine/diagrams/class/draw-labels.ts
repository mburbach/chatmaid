// ============================================================================
// Class diagram relationship labels
//
// Places a (possibly multi-line) label at the middle of a relationship line,
// padded with a space on each side. If that spot is inside a box, the label
// moves to the first clear row in the gap between the two boxes.
// ============================================================================

import { splitLines } from '../../core/multiline-draw.js'
import type { DrawContext } from './draw-context.js'
import { isInsideBox } from './draw-context.js'
import { paddedLabelWidth } from './layout.js'
import { laneRow } from './lanes.js'
import { drawOwnLabel } from './own-line.js'
import { drawSideReturnLabel } from './side-return.js'
import { drawRightReturnLabel } from './side-return-right.js'
import { drawTwoWayLabel } from './two-way-skip.js'
import type { DrawnRoute, Piece, Route, RouteShape } from './route.js'

/** Where the label wants to sit: middle row and middle column of the line. */
function idealPosition(r: Route): { baseMidY: number; idealMidX: number } {
  const idealMidX = Math.floor((r.fromCX + r.toCX) / 2)
  if (r.fromBY < r.toTY) {
    // Target below source: place in gap between source bottom and target top
    return { baseMidY: Math.floor((r.fromBY + 1 + r.toTY - 1) / 2), idealMidX }
  }
  if (r.toBY < r.fromP.y) {
    // Target above source: place in gap between target bottom and source top
    return { baseMidY: Math.floor((r.toBY + 1 + r.fromP.y - 1) / 2), idealMidX }
  }
  // Same level: place label at midpoint of the detour line
  return { baseMidY: laneRow(r), idealMidX }
}

/** True if the row y, over the label's padded width, touches a box other than source/target. */
function rowHitsBox(ctx: DrawContext, r: Route, y: number, idealMidX: number, labelWidth: number): boolean {
  const labelStart = Math.max(0, idealMidX - Math.floor(labelWidth / 2))
  for (let x = labelStart; x < labelStart + labelWidth; x++) {
    if (isInsideBox(ctx, x, y, r.excludeIds)) return true
  }
  return false
}

/** Find a clear vertical position for the label (not inside any box). */
function findLabelY(ctx: DrawContext, r: Route, lineCount: number, baseMidY: number, idealMidX: number, labelWidth: number): number {
  const halfHeight = Math.floor(lineCount / 2)

  let labelInBox = false
  for (let i = 0; i < lineCount && !labelInBox; i++) {
    labelInBox = rowHitsBox(ctx, r, baseMidY - halfHeight + i, idealMidX, labelWidth)
  }
  if (!labelInBox) return baseMidY

  // Place label in the first clear row of the gap between source and target
  for (let y = r.fromBY + 1; y <= r.toTY - 1; y++) {
    if (!rowHitsBox(ctx, r, y, idealMidX, labelWidth)) return y
  }
  return baseMidY
}

/** Write padded label lines from row startY; startColumn gives each line's first column from its width. */
function writeLabel(ctx: DrawContext, lines: string[], startY: number, startColumn: (width: number) => number): void {
  const { canvas } = ctx
  for (let lineIdx = 0; lineIdx < lines.length; lineIdx++) {
    const paddedLine = ` ${lines[lineIdx]!} `
    const y = startY + lineIdx
    const x = startColumn(paddedLine.length)
    // Ensure canvas is wide enough for the label
    const labelEnd = x + paddedLine.length
    if (labelEnd > 0 && y >= 0) {
      canvas.grow(Math.max(labelEnd, 1), Math.max(y + 1, 1))
    }
    // Overwrite line characters with the padded label
    for (let i = 0; i < paddedLine.length; i++) {
      const lx = x + i
      if (lx >= 0 && y >= 0) canvas.set(lx, y, paddedLine[i]!, 'text')
    }
  }
}

interface Spot {
  x: number
  y: number
}

/** True if this line bends, or another line runs sideways across it on its bend row. */
function needsBesideLabel(shape: RouteShape, others: DrawnRoute[]): boolean {
  if (shape.spanFrom !== shape.spanTo) return true
  return others.some(o => o.shape !== undefined && o.shape.bendY === shape.bendY
    && Math.min(o.shape.spanFrom, o.shape.spanTo) <= shape.targetPiece.x
    && shape.targetPiece.x <= Math.max(o.shape.spanFrom, o.shape.spanTo))
}

/** True if other lines end in the same vertical piece into the target. */
function sharesTargetPiece(d: DrawnRoute, shape: RouteShape, others: DrawnRoute[]): boolean {
  return others.some(o => o.shape !== undefined && o.route.rel.to === d.route.rel.to
    && o.shape.targetPiece.x === shape.targetPiece.x)
}

/** Spots next to a vertical piece: right of it, then left (never off the canvas), from the bend side. */
function spotsNextTo(piece: Piece, lineCount: number, width: number, bendAtTop: boolean): Spot[] {
  const spots: Spot[] = []
  const rows = piece.hi - piece.lo + 1 - lineCount
  for (let i = 0; i <= rows; i++) {
    spots.push({ x: piece.x + 1, y: bendAtTop ? piece.lo + i : piece.hi - lineCount + 1 - i })
  }
  const left = spots.map(spot => ({ x: piece.x - width, y: spot.y }))
  return [...spots, ...left].filter(spot => spot.x >= 0)
}

/**
 * Where the label of a bent, forked or merging line goes: beside the vertical
 * piece to the target, or the one at the source if the target piece is shared,
 * in the first spot that is still empty. Undefined for a lone straight line
 * or if no spot is free.
 */
function besideSpot(ctx: DrawContext, d: DrawnRoute, drawn: DrawnRoute[], lineCount: number, width: number): Spot | undefined {
  const { shape } = d
  const others = drawn.filter(o => o !== d)
  if (!shape || !needsBesideLabel(shape, others)) return undefined
  const pieces = [shape.targetPiece, shape.sourcePiece]
  if (sharesTargetPiece(d, shape, others)) pieces.reverse()
  for (const piece of pieces) {
    const spot = spotsNextTo(piece, lineCount, width, piece.lo - 1 === shape.bendY)
      .find(s => ctx.canvas.areaFree(s.x, s.y, width, lineCount, 0))
    if (spot) return spot
  }
  return undefined
}

/**
 * Draw the relationship label (supports multi-line). On a line with a bend or
 * fork it stands beside a vertical piece, else at the middle of the line. On a
 * line with ports of its own it stands on that line, and beside the line of a two-way skip pair.
 */
export function drawRelationLabel(ctx: DrawContext, d: DrawnRoute, drawn: DrawnRoute[]): void {
  const r = d.route
  if (r.own) return drawOwnLabel(ctx, d)
  if (r.sideRight !== undefined) return drawRightReturnLabel(ctx, d)
  if (r.sideReturn !== undefined) return drawSideReturnLabel(ctx, d, drawn)
  if (r.twoWay) return drawTwoWayLabel(ctx, d)
  const lines = splitLines(r.rel.label!)
  const maxLabelWidth = paddedLabelWidth(r.rel.label!)
  const beside = besideSpot(ctx, d, drawn, lines.length, maxLabelWidth)
  if (beside) {
    writeLabel(ctx, lines, beside.y, () => beside.x)
    return
  }
  const { baseMidY, idealMidX } = idealPosition(r)

  const labelY = findLabelY(ctx, r, lines.length, baseMidY, idealMidX, maxLabelWidth)
  // Center lines vertically around labelY, start never negative
  const startY = labelY - Math.floor(lines.length / 2)
  writeLabel(ctx, lines, startY, width => Math.max(0, idealMidX - Math.floor(width / 2)))
}
