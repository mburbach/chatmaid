// ============================================================================
// ASCII renderer — the rail of an edge of a planned fan-out
//
// An edge of a fan-out (see fan-out-plan.ts) runs across the flow on a rail
// of its own, the rows (TD) or columns (LR) between its source and the next
// level. The edges routed first, those of the outermost targets, take the
// rails nearest to the source, so every edge goes round the drops of the
// ones further out. The search only prefers the rail: a step across the flow
// off the rail costs more, but a blocked rail is left.
// ============================================================================

import type { AsciiEdge, AsciiGraph } from './graph-types.js'
import { Right } from './graph-types.js'
import { endAnchor } from './edge-ends.js'
import type { StepCost } from './pathfinder.js'

/** Price of a step across the flow, off the edge's rail. */
const OFF_RAIL_COST = 4

/** The line of the grid the rail of the edge lies on, along the flow. */
function railLine(graph: AsciiGraph, edge: AsciiEdge, flow: 'x' | 'y'): number {
  const first = graph.frames.gapAfter(flow, endAnchor(graph, edge, true)[flow] + graph.block.last)
  return Math.min(first + edge.fanOut!.track, endAnchor(graph, edge, false)[flow] - 1)
}

/** The cost that keeps the edge on its rail, or undefined if the edge belongs to no planned fan-out. */
export function railStepCost(graph: AsciiGraph, edge: AsciiEdge): StepCost | undefined {
  if (!edge.fanOut) return undefined
  const flow = edge.fanOut.side.x === Right.x && edge.fanOut.side.y === Right.y ? 'x' : 'y'
  const rail = railLine(graph, edge, flow)
  const cross = flow === 'x' ? 'y' : 'x'
  // A step across the flow keeps the line along the flow: that is the way of a rail
  return (current, next) => next[cross] !== current[cross] && current[flow] !== rail ? OFF_RAIL_COST : 0
}
