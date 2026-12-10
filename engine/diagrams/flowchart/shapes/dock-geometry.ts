// ============================================================================
// Where the docks of a box stand, measured from its walls
//
// The cell of a dock comes from the grid (see gridToDrawingCoord): a line
// stands in the middle of its column or row, a fine line after the middle of
// its block in the first half. The box starts at the line of its border
// column. These functions say where the docks stand relative to the walls of
// the box from the sizes the shape asks for, before the grid has any size, so
// the shape (see outlined.ts) and the docks it offers (see node-docks.ts) agree
// on one calculation. They work along one axis: the columns for the top and
// bottom side, the rows for the left and right side.
// ============================================================================

import { offsetInLine } from '../grid-coords.js'
import { DOCK_LANE } from '../grid-dock-sizes.js'

/**
 * Distance from the first wall of the box to the dock of the outermost lane
 * before the middle. `outer` is the size of the border column (row) of the box.
 * Lanes further in stand further from the wall, and a lane whose partner is
 * unused is no nearer: the outermost lane is the nearest any dock can be.
 */
export function firstLaneOffset(outer: number): number {
  return outer - offsetInLine(outer, undefined) + offsetInLine(DOCK_LANE, 'before')
}

/** Distance from the dock of the outermost lane after the middle to the last wall of the box. */
export function lastLaneInset(outer: number): number {
  return offsetInLine(outer, undefined) + DOCK_LANE - offsetInLine(DOCK_LANE, 'after')
}

/** Distance from the first wall of the box to the middle dock, with no lanes beside it. */
export function middleDockOffset(outer: number, inner: number): number {
  return outer - offsetInLine(outer, undefined) + offsetInLine(inner, undefined)
}
