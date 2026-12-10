// ============================================================================
// ER diagrams — route planning
//
// Plans the routes of all relationships that do not simply run from one box
// to its neighbor in the same row:
//
//   - vertical relationships between neighboring rows: from the bottom of the
//     upper box to the top of the lower one, straight or with one horizontal
//     piece in the gap between the rows,
//   - vertical relationships across more than one row: in a detour column of
//     their own around the boxes of the rows in between,
//   - jumps over boxes of the same row: down from both boxes into the gap
//     below the row and horizontally there.
//
// Each box side spreads its relationships over attachment points. Each gap
// holds horizontal pieces ("segments") with stubs going up and down, and
// vertical lines passing through. The pieces of a gap get the order with
// the fewest crossings, one lane each.
//
//   attachments.ts  attachment points of each box side
//   crossings.ts    costs and the best order of the pieces in a gap
//   gaps.ts         pieces of each gap for fixed detour columns
//   detours.ts      choice of the detour columns
// ============================================================================

import type { ErRelationship } from './types.js'
import type { ErLayout, PlacedEntity } from './layout.js'
import type { BoxSide } from './attachments.js'
import { chooseDetourColumns } from './detours.js'
import { route } from './gaps.js'

export interface Routes {
  /** Column of each relationship across more than one row. */
  detours: Map<ErRelationship, number>
  /** x where a relationship leaves or enters the given side of a box. */
  attachX: (p: PlacedEntity, side: BoxSide, rel: ErRelationship) => number
  /** Relationships of each box side (key `<id>:<side>`), from left to right. */
  sides: Map<string, ErRelationship[]>
  /** Horizontal pieces of gap r from top to bottom, one lane each. */
  gapLanes: Map<number, ErRelationship[]>
}

/**
 * Plan all routes. May move all boxes to the right, if a detour column lies
 * left of all boxes.
 */
export function planRoutes(layout: ErLayout): Routes {
  const detours = chooseDetourColumns(layout)
  const { attachX, sides, gapLanes } = route(layout, detours)
  return { detours, attachX, sides, gapLanes }
}
