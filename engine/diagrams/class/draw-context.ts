// ============================================================================
// Class diagram drawing context
//
// What every draw function needs, in one object, plus the collision queries
// that routing and label placement ask about the placed boxes.
// ============================================================================

import type { LineCanvas } from '../../core/line-canvas.js'
import type { ClassDiagram } from './types.js'
import type { ClassLayout, PlacedClass } from './layout.js'

/** Last column a box blocks: its right wall, or with loops their extent plus one blank column. */
function lastBlockedColumn(p: PlacedClass): number {
  const wall = p.x + p.width - 1
  return p.loops ? wall + p.loops.plan.extent + 1 : wall
}

export interface DrawContext {
  diagram: ClassDiagram
  layout: ClassLayout
  useAscii: boolean
  canvas: LineCanvas
}

/** Check if a point (x, y) is inside any class box, or in the room right of it taken by its loops. */
export function isInsideBox(ctx: DrawContext, x: number, y: number, excludeIds?: Set<string>): boolean {
  for (const [id, p] of ctx.layout.placed.entries()) {
    if (excludeIds?.has(id)) continue
    if (x >= p.x && x <= lastBlockedColumn(p) && y >= p.y && y <= p.y + p.height - 1) {
      return true
    }
  }
  return false
}

/** True if no box (outside excludeIds) covers column x in the rows y1..y2. */
function isColumnClear(ctx: DrawContext, x: number, y1: number, y2: number, excludeIds: Set<string>): boolean {
  for (let y = Math.min(y1, y2); y <= Math.max(y1, y2); y++) {
    if (isInsideBox(ctx, x, y, excludeIds)) return false
  }
  return true
}

/** Find a clear vertical column for routing that doesn't pass through any boxes */
export function findClearColumn(ctx: DrawContext, startX: number, y1: number, y2: number, excludeIds: Set<string>): number {
  const totalW = ctx.layout.width
  // Try the original column first
  if (isColumnClear(ctx, startX, y1, y2, excludeIds)) return startX

  // Try columns to the left and right, alternating
  for (let offset = 1; offset < totalW + 10; offset++) {
    const rightX = startX + offset
    if (isColumnClear(ctx, rightX, y1, y2, excludeIds)) return rightX

    const leftX = startX - offset
    if (leftX >= 0 && isColumnClear(ctx, leftX, y1, y2, excludeIds)) return leftX
  }

  // Fallback to right edge of canvas + some extra space
  return totalW + 2
}
