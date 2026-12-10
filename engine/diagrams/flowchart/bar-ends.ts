// ============================================================================
// ASCII renderer — an edge against the flow meets a fork or join at its end
//
// A line that runs against the flow, or beside it, does not run into the bar
// from the front like the branches; it goes round them and ends with its
// arrow on the end of the bar (or starts there):
//
//   ━━━━━━━━━━━━━━━◄────┐
//     │         │       │
//     ▼         ▼       │
//   ╭───╮     ╭───╮     │
//   │ A │     │ B │     │
//   ╰─┬─╯     ╰─┬─╯     │
//     ▼         ▼       │
//   ━━━━━━━━━━━━━━━─────┘
//
// The router docks such an edge on the side of the node (see edge-ends.ts) and
// takes it round the bar (see bar-spans.ts). Here its route is laid on the
// line of the bar: from the dock it runs along the grid line the bar lies on
// to the outermost line of the route. Where the route started or ended in
// the middle of the cell beside the bar, it now lies on the bar, which covers
// the part within its span, and fork-bars.ts puts the arrow next to its end.
// ============================================================================

import type { AsciiEdge, AsciiGraph, GridCoord } from './graph-types.js'
import { entersBarFromBehind, isAgainstFlow, isBarEnd } from './edge-ends.js'
import { barLine } from './bar-spans.js'
import { mergePath } from './pathfinder.js'

type Axis = 'x' | 'y'

/** The point on `line` along the flow and at `across` across it. */
function onLine(axes: { along: Axis; across: Axis }, line: number, across: number): GridCoord {
  return { [axes.along]: line, [axes.across]: across } as unknown as GridCoord
}

/**
 * The route from its start (`edge.path` read forwards) laid on `line`: the
 * start moves onto the line and runs along it to the outermost line across
 * the flow, `outer`, and on from the far end of the stretch the route runs
 * along that line; the way before it is dropped.
 */
function startOnLine(path: GridCoord[], axes: { along: Axis; across: Axis }, line: number, outer: number): GridCoord[] {
  let at = path.findIndex(point => point[axes.across] === outer)
  if (at <= 0) return path
  while (path[at + 1]?.[axes.across] === outer) at++
  return [onLine(axes, line, path[0]![axes.across]), onLine(axes, line, outer), ...path.slice(at)]
}

/** The same for the end of the route, read backwards. */
function endOnLine(path: GridCoord[], axes: { along: Axis; across: Axis }, line: number, outer: number): GridCoord[] {
  return startOnLine([...path].reverse(), axes, line, outer).reverse()
}

/** Lay the routes of the edges against the flow on the lines of the bars they meet. */
export function reachBarEnds(graph: AsciiGraph): void {
  const axes = graph.config.graphDirection === 'LR' ? { along: 'x' as const, across: 'y' as const } : { along: 'y' as const, across: 'x' as const }
  for (const edge of graph.edges) {
    if (edge.path.length < 3 || edge.from === edge.to || !isAgainstFlow(graph, edge) || entersBarFromBehind(graph, edge)) continue
    for (const leaving of [true, false]) {
      if (isBarEnd(edge, leaving)) layOnBar(graph, edge, leaving, axes)
    }
  }
}

/** Lay one end of the route on the line of its bar. */
function layOnBar(graph: AsciiGraph, edge: AsciiEdge, leaving: boolean, axes: { along: Axis; across: Axis }): void {
  const side = (leaving ? edge.startDir : edge.endDir)[axes.across] - 1
  const across = edge.path.map(point => point[axes.across])
  const outer = side > 0 ? Math.max(...across) : Math.min(...across)
  const line = barLine(graph, leaving ? edge.from : edge.to)
  const moved = leaving ? startOnLine(edge.path, axes, line, outer) : endOnLine(edge.path, axes, line, outer)
  edge.path = mergePath(moved)
}
