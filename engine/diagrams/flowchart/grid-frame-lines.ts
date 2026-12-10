// ============================================================================
// ASCII renderer — inserting the frame lines of subgraphs into the grid
//
// A subgraph frame is made of grid lines: in front of the first block of the
// subgraph a `frame` line and a `pad` line (the blank between frame and
// boxes), behind its last block a `pad` and a `frame` line. The gap between
// two blocks stays whole: the frame lines of a subgraph that ends there lie in
// front of it, those of a subgraph that starts there behind it. Frames inside
// frames lie further in; frames of the same nesting level that start or end
// at the same line (side by side, or one over the other) share their lines.
// Lanes (swimlanes) span the whole flow: along it every lane reaches from the
// first to the last block of all lanes.
// Everything that is behind a new line moves back by one: the nodes and the
// slots of long edges, on both axes. Call it after the nodes are placed and
// the tracks are added, before any size is requested (see frame-grid.ts).
// ============================================================================

import type { AsciiGraph, AsciiSubgraph, GridCoord } from './graph-types.js'
import { rebuildGrid } from './grid-block.js'
import { findLanes, isLane } from './grid-lanes.js'
import { FrameGrid, type FrameAxis, type FrameLine, type FrameRect } from './frame-grid.js'
import { innerTracks } from './frame-tracks.js'
import { titleRowsBelow } from './frame-title-lines.js'

/** The lines of one side of one nesting level, to be put in front of grid line `position`. */
interface LinePair {
  position: number
  side: 'leading' | 'trailing'
  depth: number
  frames: AsciiSubgraph[]
  /** Free tracks in front of the pad line of a trailing pair, inside its frames (see frame-tracks.ts). */
  tracks: number
}

/** First and last grid line that the blocks of a frame take on one axis. */
interface Span {
  lo: number
  hi: number
}

/** Where the lines of a frame lie on one axis: the frame line in front and the one behind. */
type FrameEnds = { first: number; last: number }

/** Put the frame lines of all subgraphs into the grid; the nodes and slots move. Returns where the frames are. */
export function insertFrameLines(graph: AsciiGraph, slots: GridCoord[]): FrameGrid {
  const frames = graph.subgraphs.filter(sg => sg.nodes.length > 0)
  if (frames.length === 0) return FrameGrid.EMPTY
  const lines: FrameLine[] = []
  const ends = new Map<AsciiSubgraph, Partial<Record<FrameAxis, FrameEnds>>>()
  const shifts = {} as Record<FrameAxis, (index: number) => number>
  for (const axis of ['x', 'y'] as const) {
    const pairs = orderedPairs(planPairs(graph, frames, axis))
    lines.push(...numberLines(axis, pairs, ends))
    shifts[axis] = shiftOf(pairs)
  }
  moveBehindNewLines(graph, slots, shifts)
  const rects = frames.map(frame => rectOf(frame, ends.get(frame)!))
  return new FrameGrid(lines, rects, titleRowsOf(rects))
}

/** The padding rows inside the top of the frames whose title has further lines. */
function titleRowsOf(rects: FrameRect[]): Set<number> {
  return new Set(rects.filter(rect => titleRowsBelow(rect.frame) > 0).map(rect => rect.y0 + 1))
}

/** The pairs of lines the frames need on one axis, one for each side, position and nesting level. */
function planPairs(graph: AsciiGraph, frames: AsciiSubgraph[], axis: FrameAxis): LinePair[] {
  const pairs = new Map<string, LinePair>()
  const tracks = innerTracks(graph, frames, axis)
  for (const frame of frames) {
    const span = spanOf(graph, frame, axis)
    const depth = depthOf(frame)
    for (const [side, position] of [['leading', span.lo], ['trailing', span.hi + 1]] as const) {
      const key = `${side}:${position}:${depth}`
      const pair = pairs.get(key) ?? { position, side, depth, frames: [], tracks: 0 }
      pair.frames.push(frame)
      if (side === 'trailing') pair.tracks = Math.max(pair.tracks, tracks.get(frame) ?? 0)
      pairs.set(key, pair)
    }
  }
  return [...pairs.values()]
}

/** The grid lines the blocks of a frame take. Lanes reach along the flow from the first to the last block of all lanes. */
function spanOf(graph: AsciiGraph, frame: AsciiSubgraph, axis: FrameAxis): Span {
  const alongFlow = axis === (graph.config.graphDirection === 'LR' ? 'x' : 'y')
  const members = isLane(graph, frame) && alongFlow ? findLanes(graph).flatMap(lane => lane.nodes) : frame.nodes
  const starts = members.map(node => node.gridCoord![axis])
  return { lo: Math.min(...starts), hi: Math.max(...starts) + graph.block.last }
}

function depthOf(frame: AsciiSubgraph): number {
  return frame.parent === null ? 0 : 1 + depthOf(frame.parent)
}

/**
 * The pairs in the order they are inserted: by position; at one position the
 * lines of the frames that end come first, innermost first, then those of the
 * frames that start, outermost first.
 */
function orderedPairs(pairs: LinePair[]): LinePair[] {
  const rank = (pair: LinePair) => (pair.side === 'trailing' ? -pair.depth : pair.depth + 1)
  return [...pairs].sort((a, b) => a.position - b.position || rank(a) - rank(b))
}

/** The lines of the pairs with their new indices, and where each frame has its first and last frame line. */
function numberLines(
  axis: FrameAxis, pairs: LinePair[], ends: Map<AsciiSubgraph, Partial<Record<FrameAxis, FrameEnds>>>,
): FrameLine[] {
  const lines: FrameLine[] = []
  let before = 0
  pairs.forEach(pair => {
    // Every pair before this one has put its lines in front of this position; the tracks come before the pad
    const first = pair.position + before + pair.tracks
    before += sizeOf(pair)
    const roles = pair.side === 'leading' ? (['frame', 'pad'] as const) : (['pad', 'frame'] as const)
    roles.forEach((role, i) => lines.push({ axis, index: first + i, role }))
    const frameLine = first + roles.indexOf('frame')
    for (const frame of pair.frames) {
      const own = ends.get(frame) ?? {}
      own[axis] = { first: own[axis]?.first ?? frameLine, last: frameLine }
      ends.set(frame, own)
    }
  })
  return lines
}

/** Where a line moves to: back by the lines of every pair that is put in front of it. */
function shiftOf(pairs: LinePair[]): (index: number) => number {
  return index => index + pairs.filter(pair => pair.position <= index).reduce((sum, pair) => sum + sizeOf(pair), 0)
}

/** How many lines the pair puts into the grid: its frame and pad line and its free tracks. */
function sizeOf(pair: LinePair): number {
  return 2 + pair.tracks
}

function rectOf(frame: AsciiSubgraph, ends: Partial<Record<FrameAxis, FrameEnds>>): FrameRect {
  return { frame, x0: ends.x!.first, x1: ends.x!.last, y0: ends.y!.first, y1: ends.y!.last }
}

/** Move nodes and slots behind the new lines and reserve the blocks again. */
function moveBehindNewLines(
  graph: AsciiGraph, slots: GridCoord[], shifts: Record<FrameAxis, (index: number) => number>,
): void {
  const moved = (at: GridCoord): GridCoord => ({ x: shifts.x(at.x), y: shifts.y(at.y) })
  for (const node of graph.nodes) node.gridCoord = moved(node.gridCoord!)
  for (const slot of slots) Object.assign(slot, moved(slot))
  rebuildGrid(graph)
}
