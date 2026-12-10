// ============================================================================
// ASCII renderer — tracks between levels
//
// Between two levels of nodes the grid has one free row (TD) or column (LR)
// for edges that run across the flow. Edges of different owners (see
// edge-occupancy.ts) must not share it, so a gap gets one track per owner
// that has to cross it sideways. In TD the bundles then take fixed tracks:
// fan-in bundles the upper ones (near their sources), fan-out bundles the
// lower ones (near their targets); single edges find their way through the
// rest.
// ============================================================================

import type { AsciiEdge, AsciiGraph, EdgeBundle } from './graph-types.js'
import { rebuildGrid } from './grid-block.js'
import { edgeOwner } from './edge-occupancy.js'
import { endAnchor } from './edge-ends.js'
import { sharedLine } from './bundle-ends.js'

type Axis = 'x' | 'y'

/** The free grid lines between two levels, both inclusive. */
interface Gap {
  first: number
  last: number
}

const flowAxis = (graph: AsciiGraph): Axis => graph.config.graphDirection === 'LR' ? 'x' : 'y'

/** Give every gap one track per owner that crosses it sideways. Needs graph.bundles. */
export function addEdgeTracks(graph: AsciiGraph): void {
  const flow = flowAxis(graph)
  const crowded = [...ownersPerGap(graph, flow)]
    .filter(([, owners]) => owners.size > 1)
    .sort(([a], [b]) => b - a)
  if (crowded.length === 0) return

  for (const [gap, owners] of crowded) shiftBehind(graph, flow, gap, owners.size - 1)
  rebuildGrid(graph)
}

/** For every gap (keyed by the last grid line in front of it): the owners that cross it sideways. */
function ownersPerGap(graph: AsciiGraph, flow: Axis): Map<number, Set<string>> {
  const gaps = new Map<number, Set<string>>()
  for (const edge of graph.edges) {
    const gap = gapCrossedSideways(graph, edge, flow)
    if (gap === undefined) continue
    const owners = gaps.get(gap) ?? new Set<string>()
    owners.add(edgeOwner(edge))
    gaps.set(gap, owners)
  }
  return gaps
}

/**
 * The gap right behind the source, if the edge has to cross the flow: the
 * target lies further along the flow and not in line. An edge that skips
 * levels is counted where it leaves its source.
 */
function gapCrossedSideways(graph: AsciiGraph, edge: AsciiEdge, flow: Axis): number | undefined {
  const cross: Axis = flow === 'x' ? 'y' : 'x'
  const from = endAnchor(graph, edge, true)
  const to = endAnchor(graph, edge, false)
  const end = from[flow] + graph.block.last
  // An edge of a planned fan-out always runs on a rail, even if its target stands in line (see fan-out-plan.ts)
  return to[flow] > end && (to[cross] !== from[cross] || (edge.fanOut !== undefined && edge.fanOut.dock !== 0)) ? end : undefined
}

/** Move every node that stands behind the gap `by` grid lines further along the flow. */
function shiftBehind(graph: AsciiGraph, flow: Axis, gap: number, by: number): void {
  for (const node of graph.nodes) {
    if (node.gridCoord![flow] > gap) node.gridCoord = { ...node.gridCoord!, [flow]: node.gridCoord![flow] + by }
  }
}

/** The rows between the end whose last line is `end` and the next level below it. */
function gapBelow(graph: AsciiGraph, end: number): Gap {
  const first = graph.frames.gapAfter('y', end)
  const below = graph.nodes.map(n => n.gridCoord!.y).filter(ny => ny > end)
  return { first, last: below.length === 0 ? first : Math.max(first, graph.frames.gapBefore('y', Math.min(...below))) }
}

/** The rows between the level above and the end whose first line is `y`. */
function gapAbove(graph: AsciiGraph, y: number): Gap {
  const last = graph.frames.gapBefore('y', y)
  const above = graph.nodes.map(n => n.gridCoord!.y + graph.block.last).filter(end => end < y)
  return { first: above.length === 0 ? last : Math.min(last, graph.frames.gapAfter('y', Math.max(...above))), last }
}

/** The gap a bundle spreads in: behind its source (fan-out) or in front of its target (fan-in). */
function gapOfBundle(graph: AsciiGraph, bundle: EdgeBundle): Gap {
  const line = sharedLine(graph, bundle)
  return bundle.type === 'fan-in' ? gapAbove(graph, line) : gapBelow(graph, line)
}

/**
 * The row of each bundle's junction (TD): per gap, fan-in bundles from the
 * top, fan-out bundles from the bottom, in the order of graph.bundles.
 */
export function junctionRows(graph: AsciiGraph): Map<EdgeBundle, number> {
  const rows = new Map<EdgeBundle, number>()
  const taken = new Map<string, { fanIn: number; fanOut: number }>()
  for (const bundle of graph.bundles) {
    const gap = gapOfBundle(graph, bundle)
    const key = `${gap.first}:${gap.last}`
    const count = taken.get(key) ?? { fanIn: 0, fanOut: 0 }
    const row = bundle.type === 'fan-in'
      ? Math.min(gap.last, gap.first + count.fanIn++)
      : Math.max(gap.first, gap.last - count.fanOut++)
    taken.set(key, count)
    rows.set(bundle, row)
  }
  return rows
}
