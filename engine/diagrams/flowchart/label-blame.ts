// ============================================================================
// Which moved routes took a label its line (see layoutWithoutLostLabels).
// ============================================================================

import type { AsciiEdge, AsciiGraph, GridCoord } from './graph-types.js'

/** A route this close to the segment of a label (in grid cells) leaves it no room. */
const BLAME_REACH = 1

/** Whether `cell` lies within BLAME_REACH of the rectangle spanned by the two ends of a label segment. */
function nearSegment([a, b]: GridCoord[], cell: GridCoord): boolean {
  return cell.x >= Math.min(a!.x, b!.x) - BLAME_REACH && cell.x <= Math.max(a!.x, b!.x) + BLAME_REACH
    && cell.y >= Math.min(a!.y, b!.y) - BLAME_REACH && cell.y <= Math.max(a!.y, b!.y) + BLAME_REACH
}

/** Whether the two edges end at a common box: moving one shifts the docks the other has to share. */
function shareBox(a: AsciiEdge, b: AsciiEdge): boolean {
  return a.from === b.from || a.from === b.to || a.to === b.from || a.to === b.to
}

/** Whether a moved route may have cost the lost edge its label line: it runs beside the segment or shares a box with it. */
function takesLine(moved: AsciiEdge, lost: AsciiEdge): boolean {
  if (shareBox(moved, lost)) return true
  return lost.labelLine.length === 2 && moved.path.some(cell => nearSegment(lost.labelLine, cell))
}

/**
 * The indexes of the edges that the second search for fewer crossings moved and that
 * may have cost an edge its label line. Only those get their first route back; other
 * moves keep the crossings they saved. Sharing a box counts because a moved route
 * changes the docks, and with them the columns and rows, of the lines at that box.
 */
export function edgesToBlame(graph: AsciiGraph): Set<number> {
  const blamed = new Set<number>()
  graph.edges.forEach((edge, i) => {
    if (edge.rerouted && graph.lostLabels.some(lost => takesLine(edge, lost))) blamed.add(i)
  })
  return blamed
}
