// ============================================================================
// ASCII renderer — the room a fork or join bar takes in the grid
//
// A bar is drawn on the junction row of its bundles, from its outermost line
// to the other one (see fork-bars.ts). The edges of the node along the flow run
// into it there; any other edge goes round it: a line that crossed the bar would look
// like a branch. The search prices the room in front of the bar high, so an
// edge against the flow (see isAgainstFlow) passes the branches on the outside
// and meets the bar at its end.
// ============================================================================

import type { AsciiEdge, AsciiGraph, AsciiNode, EdgeBundle, GridCoord } from './graph-types.js'
import { isBarState } from './compact-state.js'
import { isAgainstFlow } from './edge-ends.js'
import type { StepCost } from './pathfinder.js'

/** Price of a step into the room of a bar the edge has nothing to do with: more than any detour around the branches. */
const BAR_CELL_COST = 200

/**
 * The room in front of a bar on the grid: the columns (rows in LR) of its
 * lines up to the borders of the boxes at both ends (a line beside them would
 * leave no room for the arrow at the end of the bar), and the lines along the
 * flow from the middle of its cell to the line the bar lies on.
 */
interface BarZone {
  /** The line of the grid along the flow the bar lies on. */
  line: number
  /** The lines along the flow that the zone covers, the first one first. */
  first: number
  last: number
  /** The lines across the flow it covers. */
  from: number
  to: number
}

/** The bundles at the node: fan-ins that end at it, fan-outs that start at it. */
export function bundlesAt(graph: AsciiGraph, node: AsciiNode): EdgeBundle[] {
  return graph.bundles.filter(bundle => bundle.type === 'fan-in' ? bundle.edges[0]!.to === node : bundle.edges[0]!.from === node)
}

/** The bundle whose junction the bar of the node lies on: the one that leaves it, else the one that enters it. */
function junctionBundle(graph: AsciiGraph, node: AsciiNode): EdgeBundle | undefined {
  const bundles = bundlesAt(graph, node).filter(b => b.junctionPoint)
  return bundles.find(b => b.type === 'fan-out') ?? bundles[0]
}

/**
 * The line of the grid along the flow (row in TD, column in LR) the bar of a
 * node lies on: its junction, else the first line behind its cell, or for a
 * node without any edge the middle of its cell.
 */
export function barLine(graph: AsciiGraph, node: AsciiNode): number {
  const flow = graph.config.graphDirection === 'LR' ? 'x' : 'y'
  const junction = junctionBundle(graph, node)?.junctionPoint
  if (junction) return junction[flow]
  const alone = graph.edges.every(edge => edge.from !== node && edge.to !== node)
  return node.gridCoord![flow] + (alone ? graph.block.middle : graph.block.size)
}

/** The zone of the bar of the node, or undefined if no bundle gives it a junction (it is then a short bar beside its cell). */
function zoneOf(graph: AsciiGraph, node: AsciiNode, flow: 'x' | 'y'): BarZone | undefined {
  const across = flow === 'x' ? 'y' : 'x'
  const bundle = junctionBundle(graph, node)
  if (!bundle) return undefined
  const columns = bundle.edges.flatMap(e => e.pathToJunction ?? []).map(point => point[across])
  const line = barLine(graph, node)
  const middle = node.gridCoord![flow] + graph.block.middle
  return {
    line, first: Math.min(line, middle), last: Math.max(line, middle),
    from: Math.min(...columns) - graph.block.middle, to: Math.max(...columns) + graph.block.last - graph.block.middle,
  }
}

/**
 * The cost that keeps an edge off the zones of the bars it does not belong
 * to, or undefined if there are none: no step along the flow inside a zone
 * (the line would run beside the branches into the bar) and no step onto the
 * line of the bar (it would cross it). An edge goes round the zone instead.
 */
export function barStepCost(graph: AsciiGraph, edge: AsciiEdge): StepCost | undefined {
  if (!graph.nodes.some(isBarState)) return undefined
  const flow = graph.config.graphDirection === 'LR' ? 'x' : 'y'
  const across = flow === 'x' ? 'y' : 'x'
  // The lines along the flow that run into the bar are its own; an edge against the flow passes it as well as the others
  const own = (node: AsciiNode) => (node === edge.from || node === edge.to) && !isAgainstFlow(graph, edge)
  const zones = graph.nodes.filter(isBarState).filter(node => !own(node)).flatMap(node => zoneOf(graph, node, flow) ?? [])
  if (zones.length === 0) return undefined
  const entered = (current: GridCoord, next: GridCoord) => zones.some(zone =>
    next[across] >= zone.from && next[across] <= zone.to && next[flow] >= zone.first && next[flow] <= zone.last
    && (next[flow] === zone.line || next[flow] !== current[flow]))
  return (current, next) => (entered(current, next) ? BAR_CELL_COST : 0)
}

/**
 * The price of a finished route (see barStepCost): what the search added for
 * it, step by step, so two routes can be compared by it.
 */
export function barRouteCost(graph: AsciiGraph, edge: AsciiEdge, path: GridCoord[]): number {
  const cost = barStepCost(graph, edge)
  if (!cost) return 0
  let total = 0
  for (let i = 1; i < path.length; i++) {
    const dx = Math.sign(path[i]!.x - path[i - 1]!.x)
    const dy = Math.sign(path[i]!.y - path[i - 1]!.y)
    for (let cell = path[i - 1]!; cell.x !== path[i]!.x || cell.y !== path[i]!.y;) {
      const next = { x: cell.x + dx, y: cell.y + dy }
      total += cost(cell, next, null)
      cell = next
    }
  }
  return total
}
