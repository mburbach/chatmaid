// ============================================================================
// GitGraph lanes
//
// Each branch owns a column. The columns follow the branch order; a lane
// stands at the start of its header name, and the next one starts far enough
// right for that name and for a link between two lanes.
// ============================================================================

import type { Branch } from './types.js'

/** Cells left of the first lane. */
export const LEFT_MARGIN = 1
/** The least distance between two lanes: room for a link and its corner. */
const MIN_LANE_DISTANCE = 4
/** Cells between the end of a header name and the next one. */
const NAME_GAP = 2
/** Cells between the last header and the labels. */
const LABEL_GAP = 2

export interface Lanes {
  /** The column of each branch, by branch index. */
  x: number[]
  /** The column where the labels start. */
  labelX: number
}

/** The branch indexes from the left lane to the right one. */
function inLaneOrder(branches: readonly Branch[]): number[] {
  return branches.map((_, index) => index).sort((a, b) => branches[a]!.order - branches[b]!.order || a - b)
}

/** `nameWidth` is the width a branch's header takes (1 when no header is drawn). */
export function placeLanes(branches: readonly Branch[], nameWidth: (branch: Branch) => number): Lanes {
  const x: number[] = []
  let next = LEFT_MARGIN
  let headerEnd = LEFT_MARGIN
  for (const index of inLaneOrder(branches)) {
    const width = nameWidth(branches[index]!)
    x[index] = next
    headerEnd = next + width
    next += Math.max(width + NAME_GAP, MIN_LANE_DISTANCE)
  }
  return { x, labelX: headerEnd + LABEL_GAP }
}
