// ============================================================================
// ASCII renderer — branches of bundles that cross foreign lines
//
// Bundles are routed before all other edges (see grid.ts), and an edge is
// searched again for fewer crossings (see crossing-retry.ts) only against the
// lines routed before it. A branch of a bundle is never searched again, and the
// edges routed after it have to cross it where it stands: a back edge straight
// up between two nodes crosses it rather than take a long detour.
//
// So the branches whose leg crosses foreign lines are told here, and the layout
// is tried once more with those edges outside their bundles (see render.ts). In
// that layout each of them gets the second search once more after all other
// edges are routed, against all their lines.
// ============================================================================

import type { AsciiEdge, AsciiGraph } from './graph-types.js'
import { EdgeOccupancy, edgeOwner, routeOwner } from './edge-occupancy.js'
import { retryAgainstAllLines } from './edge-routing.js'

/**
 * The lines of all edges for which `keeps` holds. The occupancy of the routing
 * holds the edge's own lines too: where a foreign line crosses one of them, the
 * cell runs both ways and no longer reads as a crossing.
 */
function linesOf(graph: AsciiGraph, keeps: (edge: AsciiEdge) => boolean): EdgeOccupancy {
  const lines = new EdgeOccupancy(graph.fineLines)
  for (const edge of graph.edges) if (keeps(edge)) lines.record(routeOwner(edge, edge.path[0]), edge.path)
  return lines
}

/** The indexes in `graph.edges` of bundled edges whose own leg (from or to its junction) crosses a line of another bundle or edge. */
export function crossedBranches(graph: AsciiGraph): number[] {
  const outsideOf = new Map<AsciiEdge['bundle'], EdgeOccupancy>()
  const crosses = (edge: AsciiEdge): boolean => {
    if (!outsideOf.has(edge.bundle)) outsideOf.set(edge.bundle, linesOf(graph, other => other.bundle !== edge.bundle))
    return outsideOf.get(edge.bundle)!.crossings(edgeOwner(edge), edge.pathToJunction ?? []) > 0
  }
  return graph.edges.flatMap((edge, i) => edge.bundle && crosses(edge) ? [i] : [])
}

/** Search every edge kept out of its bundle (LayoutConfig.unbundled) again for fewer crossings, against the lines of all others. */
export function rerouteUnbundled(graph: AsciiGraph): void {
  const unbundled = graph.config.unbundled
  if (!unbundled) return
  for (const edge of graph.edges.filter((_, i) => unbundled.has(i))) {
    if (retryAgainstAllLines(graph, edge, linesOf(graph, other => other !== edge))) graph.fineLines.useLinesOf(edge.path)
  }
}
