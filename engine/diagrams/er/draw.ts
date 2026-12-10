// ============================================================================
// ER diagrams — drawing boxes and relationships
//
// Draws along the routes planned in routes.ts. Each relationship function
// returns the drawer for its label (labels.ts), or undefined without label.
// ============================================================================

import type { ErRelationship } from './types.js'
import { drawMultiBox, classifyBoxChar } from '../../core/multi-box.js'
import type { LineCanvas } from '../../core/line-canvas.js'
import { getCrowsFootChars, getVerticalCrowsFootChars } from './crows-foot.js'
import { type LabelDrawer, horizontalLabel, jumpLabel, verticalLabel } from './labels.js'
import { type PlacedEntity, type PlacedLayout, centerX, gapTop, isJump, laneY, rowOfBox, rowSpan, upperAndLower } from './layout.js'
import type { Routes } from './routes.js'
import { middleLineRow } from './neighbor-pairs.js'

interface Strokes {
  /** Line characters: solid for identifying, dashed for other relationships. */
  h: string
  v: string
  /** Side wall of a box, always solid. */
  wall: string
  useAscii: boolean
}

export function drawBoxes(canvas: LineCanvas, layout: PlacedLayout, useAscii: boolean): void {
  for (const p of layout.placed.values()) {
    const boxCanvas = drawMultiBox(p.sections, useAscii)
    for (let bx = 0; bx < boxCanvas.length; bx++) {
      for (let by = 0; by < boxCanvas[0]!.length; by++) {
        const ch = boxCanvas[bx]![by]!
        if (ch !== ' ') canvas.set(p.x + bx, p.y + by, ch, classifyBoxChar(ch))
      }
    }
  }
}

/**
 * Draw one relationship. Call canvas.startGroup() before. Draws
 * nothing if one of the two boxes is not placed.
 */
export function drawRelationship(
  canvas: LineCanvas,
  layout: PlacedLayout,
  routes: Routes,
  rel: ErRelationship,
  useAscii: boolean,
): LabelDrawer | undefined {
  const strokes: Strokes = {
    h: rel.identifying ? (useAscii ? '-' : '─') : (useAscii ? '.' : '╌'),
    v: rel.identifying ? (useAscii ? '|' : '│') : (useAscii ? ':' : '┊'),
    wall: useAscii ? '|' : '│',
    useAscii,
  }
  const e1 = layout.placed.get(rel.entity1)
  const e2 = layout.placed.get(rel.entity2)
  if (!e1 || !e2) return undefined
  if (isJump(layout, rel)) return drawJump(canvas, layout, routes, rel, e1, e2, strokes)
  if (rowOfBox(layout, e1) === rowOfBox(layout, e2)) return drawHorizontal(canvas, layout, rel, e1, e2, strokes)
  return drawVertical(canvas, layout, routes, rel, strokes)
}

/**
 * Horizontal connection: right side of the left box → left side of the right
 * box, in a row where both boxes have a side wall, as close as possible to
 * the middle of the left box (no. 19).
 */
function drawHorizontal(canvas: LineCanvas, layout: PlacedLayout, rel: ErRelationship, e1: PlacedEntity, e2: PlacedEntity, s: Strokes): LabelDrawer | undefined {
  const e1First = centerX(e1) < centerX(e2)
  const [left, right] = e1First ? [e1, e2] : [e2, e1]
  const [leftCard, rightCard] = e1First
    ? [rel.cardinality1, rel.cardinality2]
    : [rel.cardinality2, rel.cardinality1]

  const startX = left.x + left.width
  const endX = right.x - 1
  const planned = layout.pairRows.get(rel)
  const lineY = planned !== undefined ? left.y + planned : singleLineY(canvas, left, right, s)

  for (let x = startX; x <= endX; x++) canvas.set(x, lineY, s.h, 'line')

  // Crow's foot markers at both ends
  const leftChars = getCrowsFootChars(leftCard, s.useAscii, false)
  for (let i = 0; i < leftChars.length; i++) {
    canvas.set(startX + i, lineY, leftChars[i]!, 'arrow')
  }
  const rightChars = getCrowsFootChars(rightCard, s.useAscii, true)
  for (let i = 0; i < rightChars.length; i++) {
    canvas.set(endX - rightChars.length + 1 + i, lineY, rightChars[i]!, 'arrow')
  }

  return rel.label ? horizontalLabel(canvas, rel, startX, endX, lineY) : undefined
}

/** Row of the only line between two neighbors: a row with a wall in both boxes, nearest to the middle of the left box. */
function singleLineY(canvas: LineCanvas, left: PlacedEntity, right: PlacedEntity, s: Strokes): number {
  const wallAt = (box: PlacedEntity, y: number) => canvas.at(box === left ? box.x + box.width - 1 : box.x, box.y + y) === s.wall
  return left.y + middleLineRow(left, right, wallAt)
}

/**
 * Vertical connection: bottom of the upper box → top of the lower box, as one
 * polyline. A straight line needs no horizontal piece. A bent line has one in
 * its lane of the gap. A detour runs in the gap below the upper row to its
 * column, down the column and in the gap above the lower row to the box.
 */
function drawVertical(canvas: LineCanvas, layout: PlacedLayout, routes: Routes, rel: ErRelationship, s: Strokes): LabelDrawer | undefined {
  const [upper, lower] = upperAndLower(layout, rel)
  const [upperCard, lowerCard] = upper.entity.id === rel.entity1
    ? [rel.cardinality1, rel.cardinality2]
    : [rel.cardinality2, rel.cardinality1]

  const startY = upper.y + upper.height
  const endY = lower.y - 1
  const upperX = routes.attachX(upper, 'bottom', rel)
  const lowerX = routes.attachX(lower, 'top', rel)
  const col = routes.detours.get(rel)
  const bent = col !== undefined || upperX !== lowerX
  const { midY, upperEndY } = verticalRows(layout, routes, rel, endY, bent)

  const path: Array<[number, number]> = col !== undefined
    ? [[upperX, startY], [upperX, upperEndY], [col, upperEndY], [col, midY], [lowerX, midY], [lowerX, endY]]
    : bent
      ? [[upperX, startY], [upperX, midY], [lowerX, midY], [lowerX, endY]]
      : [[upperX, startY], [upperX, endY]]
  drawPolyline(canvas, path, s)

  // Crow's foot markers, stacked
  const upperChars = getVerticalCrowsFootChars(upperCard, s.useAscii, true)
  for (let i = 0; i < upperChars.length; i++) {
    canvas.set(upperX, startY + i, upperChars[i]!, 'arrow')
  }
  const lowerChars = getVerticalCrowsFootChars(lowerCard, s.useAscii, false)
  for (let i = 0; i < lowerChars.length; i++) {
    canvas.set(lowerX, endY - lowerChars.length + 1 + i, lowerChars[i]!, 'arrow')
  }

  return rel.label
    ? verticalLabel(canvas, rel, { upperX, lowerX, startY, endY, upperEndY, midY, bent })
    : undefined
}

/** Rows of the horizontal pieces of a vertical relationship. */
function verticalRows(layout: PlacedLayout, routes: Routes, rel: ErRelationship, endY: number, bent: boolean) {
  const [ru, rl] = rowSpan(layout, rel)
  const lane = (r: number) => laneY(layout, r, routes.gapLanes.get(r)!.indexOf(rel))
  if (routes.detours.has(rel)) return { upperEndY: lane(ru), midY: lane(rl - 1) }
  if (bent) {
    const midY = lane(ru)
    return { upperEndY: midY, midY }
  }
  return { upperEndY: endY, midY: Math.floor((gapTop(layout, ru) + endY) / 2) }
}

/** Lines along the points of a path, with corners at the bends. */
function drawPolyline(canvas: LineCanvas, path: Array<[number, number]>, s: Strokes): void {
  for (let i = 1; i < path.length; i++) {
    const [ax, ay] = path[i - 1]!
    const [bx, by] = path[i]!
    for (let x = Math.min(ax, bx); x <= Math.max(ax, bx); x++) {
      for (let y = Math.min(ay, by); y <= Math.max(ay, by); y++) {
        canvas.set(x, y, ax === bx ? s.v : s.h, 'line')
      }
    }
  }
  for (let i = 1; i < path.length - 1; i++) {
    const [px, py] = path[i - 1]!
    const [x, y] = path[i]!
    const [nx, ny] = path[i + 1]!
    // A corner joins "up" with the side the path continues to, or "down"
    // with the side it comes from.
    const up = py < y || ny < y
    const toRight = px > x || nx > x
    const ch = s.useAscii ? '+' : up ? (toRight ? '└' : '┘') : (toRight ? '┌' : '┐')
    canvas.set(x, y, ch, 'corner')
  }
}

/**
 * Jump over boxes of the same row: down from the bottom of both boxes into
 * the gap below the row, horizontally there in its lane.
 */
function drawJump(
  canvas: LineCanvas,
  layout: PlacedLayout,
  routes: Routes,
  rel: ErRelationship,
  e1: PlacedEntity,
  e2: PlacedEntity,
  s: Strokes,
): LabelDrawer | undefined {
  const [left, right] = e1.x < e2.x ? [e1, e2] : [e2, e1]
  const [leftCard, rightCard] = e1.x < e2.x
    ? [rel.cardinality1, rel.cardinality2]
    : [rel.cardinality2, rel.cardinality1]
  const r = rowOfBox(layout, left)
  const y = laneY(layout, r, routes.gapLanes.get(r)!.indexOf(rel))
  const lx = routes.attachX(left, 'bottom', rel)
  const rx = routes.attachX(right, 'bottom', rel)
  const ly = left.y + left.height
  const ry = right.y + right.height
  for (let yy = ly; yy < y; yy++) canvas.set(lx, yy, s.v, 'line')
  for (let yy = ry; yy < y; yy++) canvas.set(rx, yy, s.v, 'line')
  for (let x = lx + 1; x < rx; x++) canvas.set(x, y, s.h, 'line')
  canvas.set(lx, y, s.useAscii ? '+' : '└', 'corner')
  canvas.set(rx, y, s.useAscii ? '+' : '┘', 'corner')
  const leftChars = getVerticalCrowsFootChars(leftCard, s.useAscii, true)
  const rightChars = getVerticalCrowsFootChars(rightCard, s.useAscii, true)
  for (let i = 0; i < leftChars.length; i++) canvas.set(lx, ly + i, leftChars[i]!, 'arrow')
  for (let i = 0; i < rightChars.length; i++) canvas.set(rx, ry + i, rightChars[i]!, 'arrow')

  return rel.label ? jumpLabel(canvas, rel, lx, rx, y, s.h, ly) : undefined
}
