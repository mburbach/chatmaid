// ============================================================================
// ASCII renderer — foreign nodes out of the frames
//
// The placements of swimlanes and of subgraphs with their own direction know
// nothing of the frames, so a node may stand where another subgraph's frame
// will be. Such a node moves out: one stride is opened across the flow
// behind the frame, the node goes there and keeps its place along the flow.
// Inner frames come first. The nodes behind the frame move back by one
// stride, so no two blocks meet. Call it after the nodes are placed, before
// the tracks are added.
// ============================================================================

import type { AsciiGraph, AsciiNode, AsciiSubgraph } from './graph-types.js'
import { checkBudget } from '../../core/budget.js'
import { rebuildGrid } from './grid-block.js'
import { warnFramesNotSeparated } from './warnings.js'

type Axis = 'x' | 'y'

/** Move every node that stands inside a frame it does not belong to out of it. */
export function evictForeignNodes(graph: AsciiGraph): void {
  if (graph.subgraphs.length === 0) return
  const across: Axis = graph.config.graphDirection === 'LR' ? 'y' : 'x'
  const frames = innerFirst(graph.subgraphs.filter(sg => sg.nodes.length > 0))
  const limit = graph.nodes.length * frames.length + 1
  for (let moves = 0; moves < limit; moves++) {
    if (!evictOnce(graph, frames, across)) break
  }
  if (firstForeign(graph, frames) !== undefined || firstOverlap(graph, frames, across) !== undefined) warnFramesNotSeparated(graph)
}

/** One repair: a foreign node out of its frame, else a frame out of the frame it overlaps. False if there is nothing to do. */
function evictOnce(graph: AsciiGraph, frames: AsciiSubgraph[], across: Axis): boolean {
  const foreign = firstForeign(graph, frames)
  if (foreign !== undefined) {
    moveBehind(graph, foreign.frame, [foreign.node], across)
    return true
  }
  const overlap = firstOverlap(graph, frames, across)
  if (overlap === undefined) return false
  moveBehind(graph, overlap.stays, overlap.moves.nodes, across)
  return true
}

/**
 * Two frames side by side (neither inside the other) whose areas overlap. A
 * frame inside another moves with it, so the two that count are the ones
 * just below the frames they share. The one that starts later across the
 * flow moves.
 */
function firstOverlap(graph: AsciiGraph, frames: AsciiSubgraph[], across: Axis): { stays: AsciiSubgraph; moves: AsciiSubgraph } | undefined {
  for (const [i, a] of frames.entries()) {
    for (const b of frames.slice(i + 1)) {
      if (nested(a, b)) continue
      const [first, second] = siblingsBelowCommon(a, b)
      if ((['x', 'y'] as const).every(axis => overlapsOn(graph, first, second, axis))) {
        return span(graph, first, across)[0] <= span(graph, second, across)[0] ? { stays: first, moves: second } : { stays: second, moves: first }
      }
    }
  }
  return undefined
}

/** The frames of `a` and `b` (or themselves) that are children of their closest common frame, or roots. */
function siblingsBelowCommon(a: AsciiSubgraph, b: AsciiSubgraph): [AsciiSubgraph, AsciiSubgraph] {
  const chain = (sg: AsciiSubgraph): AsciiSubgraph[] => (sg.parent === null ? [sg] : [...chain(sg.parent), sg])
  const [chainA, chainB] = [chain(a), chain(b)]
  let i = 0
  while (i < chainA.length - 1 && i < chainB.length - 1 && chainA[i] === chainB[i]) i++
  return [chainA[i]!, chainB[i]!]
}

function nested(a: AsciiSubgraph, b: AsciiSubgraph): boolean {
  const inside = (inner: AsciiSubgraph, outer: AsciiSubgraph): boolean => inner.parent !== null && (inner.parent === outer || inside(inner.parent, outer))
  return inside(a, b) || inside(b, a)
}

function overlapsOn(graph: AsciiGraph, a: AsciiSubgraph, b: AsciiSubgraph, axis: Axis): boolean {
  const [a0, a1] = span(graph, a, axis)
  const [b0, b1] = span(graph, b, axis)
  return a0 <= b1 && b0 <= a1
}

function span(graph: AsciiGraph, frame: AsciiSubgraph, axis: Axis): [number, number] {
  const starts = frame.nodes.map(n => n.gridCoord![axis])
  return [Math.min(...starts), Math.max(...starts) + graph.block.last]
}

function innerFirst(frames: AsciiSubgraph[]): AsciiSubgraph[] {
  const depth = (sg: AsciiSubgraph): number => (sg.parent === null ? 0 : 1 + depth(sg.parent))
  return [...frames].sort((a, b) => depth(b) - depth(a))
}

/** The first frame, innermost first, with a node of another subgraph inside its blocks. */
function firstForeign(graph: AsciiGraph, frames: AsciiSubgraph[]): { frame: AsciiSubgraph; node: AsciiNode } | undefined {
  const framesOf = framesByNode(frames)
  for (const frame of frames) {
    const area = areaOf(frame)
    const own = new Set(frame.nodes)
    for (const node of graph.nodes) {
      checkBudget()
      // The cheap test of the area first: most nodes are far away from most frames
      if (own.has(node) || !touches(node, area, graph.block.last)) continue
      // A node of a frame beside this one leaves with its whole frame (see firstOverlap)
      const beside = (framesOf.get(node) ?? []).some(other => !nested(other, frame) && other !== frame)
      if (!beside) return { frame, node }
    }
  }
  return undefined
}

function framesByNode(frames: AsciiSubgraph[]): Map<AsciiNode, AsciiSubgraph[]> {
  const byNode = new Map<AsciiNode, AsciiSubgraph[]>()
  for (const frame of frames) {
    for (const node of frame.nodes) {
      const list = byNode.get(node)
      if (list) list.push(frame)
      else byNode.set(node, [frame])
    }
  }
  return byNode
}

/** The smallest and the largest block start of the frame's nodes, per axis. */
type Area = Record<Axis, [number, number]>

function areaOf(frame: AsciiSubgraph): Area {
  return { x: startsRange(frame, 'x'), y: startsRange(frame, 'y') }
}

function startsRange(frame: AsciiSubgraph, axis: Axis): [number, number] {
  let low = Infinity
  let high = -Infinity
  for (const n of frame.nodes) {
    low = Math.min(low, n.gridCoord![axis])
    high = Math.max(high, n.gridCoord![axis])
  }
  return [low, high]
}

/** Whether the block of the node overlaps the area of the blocks of the frame's nodes. */
function touches(node: AsciiNode, area: Area, blockLast: number): boolean {
  return (['x', 'y'] as const).every(axis => {
    const at = node.gridCoord![axis]
    return at <= area[axis][1] + blockLast && at + blockLast >= area[axis][0]
  })
}

/**
 * Open room behind the frame across the flow and put the nodes (one node, or all of a frame) into it.
 * The strides this leaves without any node are closed again, so the grid stays as small as the
 * diagram needs. Gaps that were there before stay: the placement may want them.
 */
function moveBehind(graph: AsciiGraph, frame: AsciiSubgraph, moving: AsciiNode[], across: Axis): void {
  const free = Math.max(...frame.nodes.map(n => n.gridCoord![across])) + graph.block.stride
  const first = Math.min(...moving.map(n => n.gridCoord![across]))
  const width = Math.max(...moving.map(n => n.gridCoord![across])) - first + graph.block.stride
  // Everything behind the room moves back by its width, the old gaps with it
  const oldGaps = new Set(emptyStrides(graph, across).map(stride => (stride >= free ? stride + width : stride)))
  for (const other of graph.nodes) {
    if (!moving.includes(other) && other.gridCoord![across] >= free) {
      other.gridCoord = { ...other.gridCoord!, [across]: other.gridCoord![across] + width }
    }
  }
  for (const node of moving) node.gridCoord = { ...node.gridCoord!, [across]: node.gridCoord![across] - first + free }
  closeStrides(graph, across, emptyStrides(graph, across).filter(stride => !oldGaps.has(stride)))
}

/** The strides without any node between the first and the last stride that has one. */
function emptyStrides(graph: AsciiGraph, across: Axis): number[] {
  const used = new Set(graph.nodes.map(node => node.gridCoord![across]))
  const empty: number[] = []
  for (let stride = 0; stride < Math.max(...used); stride += graph.block.stride) {
    if (!used.has(stride)) empty.push(stride)
  }
  return empty
}

/** Close the given empty strides; the nodes behind them move up. */
function closeStrides(graph: AsciiGraph, across: Axis, closed: number[]): void {
  for (const node of graph.nodes) {
    const closedBefore = closed.filter(stride => stride < node.gridCoord![across]).length
    node.gridCoord = { ...node.gridCoord!, [across]: node.gridCoord![across] - closedBefore * graph.block.stride }
  }
  rebuildGrid(graph)
}
