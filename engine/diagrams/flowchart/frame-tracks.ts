// ============================================================================
// ASCII renderer — free tracks inside frames
//
// An edge whose two ends stand in one line (the same column or row) runs
// beside that line when another node of a frame stands between them. The
// innermost frame of each end should hold that run: leaving a side and coming
// back over it draws the line on the frame border. Beside its blocks a frame
// has only its pad lines, and edges of different owners must not share a line
// (see edge-occupancy.ts). So a frame gets free tracks behind its last block,
// inside its pad line (see grid-frame-lines.ts): one for every owner (see
// trackOwner) beyond the first whose runs overlap at one point of the line.
// The tracks are put in before routing: the search still decides which edge
// takes which line. A track no edge runs along costs no room: nothing asks
// for its width.
// ============================================================================

import type { AsciiEdge, AsciiGraph, AsciiNode, AsciiSubgraph } from './graph-types.js'
import type { FrameAxis } from './frame-grid.js'
import { edgeOwner } from './edge-occupancy.js'

/** How many owners can run beside the blocks of a frame without extra tracks: one in its pad line. */
const OWNERS_WITHOUT_TRACKS = 1

/**
 * The free tracks each frame needs on `axis` behind its last block. They are
 * computed before routing, so the lines exist when the search assigns them.
 */
export function innerTracks(graph: AsciiGraph, frames: AsciiSubgraph[], axis: FrameAxis): Map<AsciiSubgraph, number> {
  const tracks = new Map<AsciiSubgraph, number>()
  for (const frame of frames) {
    const beside = graph.edges.filter(edge => runsBesideBlocks(edge, frame, axis))
    // Without an edge that has both ends inside, every run may leave the frame once and is fine
    if (!beside.some(edge => frame.nodes.includes(edge.from) && frame.nodes.includes(edge.to))) continue
    const needed = mostOverlapping(beside, axis) - OWNERS_WITHOUT_TRACKS
    if (needed > 0) tracks.set(frame, needed)
  }
  return tracks
}

/** A stretch along the line, both ends included, that one owner runs over. */
interface Run {
  owner: string
  lo: number
  hi: number
}

/**
 * The most owners whose runs beside the line overlap at one point. Runs of
 * one owner may share a track, so they count once.
 */
function mostOverlapping(edges: AsciiEdge[], axis: FrameAxis): number {
  const runs = edges.map(edge => runOf(edge, axis))
  let most = 0
  for (const at of runs) {
    const owners = new Set(runs.filter(run => run.lo <= at.lo && at.lo <= run.hi).map(run => run.owner))
    most = Math.max(most, owners.size)
  }
  return most
}

/** The stretch between the two ends of the edge, along the line they stand in. */
function runOf(edge: AsciiEdge, axis: FrameAxis): Run {
  const along: FrameAxis = axis === 'x' ? 'y' : 'x'
  const a = edge.from.gridCoord![along]
  const b = edge.to.gridCoord![along]
  return { owner: trackOwner(edge), lo: Math.min(a, b), hi: Math.max(a, b) }
}

/**
 * The owner that counts for a track: unbundled edges of one source share a dock
 * only in one line style (see mayShareDock), so each style needs its own track.
 */
function trackOwner(edge: AsciiEdge): string {
  const owner = edgeOwner(edge)
  return owner.startsWith('from:') && !edge.bundle ? `${owner}/${edge.style}` : owner
}

/**
 * Whether the frame is the innermost frame of one end of the edge, both ends
 * stand in one line on `axis` and another node of the frame stands between them.
 */
function runsBesideBlocks(edge: AsciiEdge, frame: AsciiSubgraph, axis: FrameAxis): boolean {
  const { from, to } = edge
  if (from === to || from.gridCoord![axis] !== to.gridCoord![axis]) return false
  if (!isInnermostFrameOf(frame, from) && !isInnermostFrameOf(frame, to)) return false
  return frame.nodes.some(node => standsBetween(node, from, to, axis))
}

/** Whether the frame holds the node and none of its child frames does. */
function isInnermostFrameOf(frame: AsciiSubgraph, node: AsciiNode): boolean {
  return frame.nodes.includes(node) && !frame.children.some(child => child.nodes.includes(node))
}

/** Whether the node stands in the line of `a` and `b` on `axis`, between them. */
function standsBetween(node: AsciiNode, a: AsciiNode, b: AsciiNode, axis: FrameAxis): boolean {
  if (node === a || node === b || node.gridCoord![axis] !== a.gridCoord![axis]) return false
  const along: FrameAxis = axis === 'x' ? 'y' : 'x'
  const lo = Math.min(a.gridCoord![along], b.gridCoord![along])
  const hi = Math.max(a.gridCoord![along], b.gridCoord![along])
  return node.gridCoord![along] > lo && node.gridCoord![along] < hi
}
