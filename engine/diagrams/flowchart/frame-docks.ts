// ============================================================================
// ASCII renderer — docking cells on a subgraph frame
//
// An edge that ends at a frame docks on a cell of the frame line itself, so
// the picture shows the edge touching the frame and nothing runs inside it.
// A side of a frame offers the cells of its frame line that lie in line with
// the middle of a member box: they sit on main lines, so no box gets wider for
// them. The corners and the cells beside them are left out. The cell nearest
// to the other end of the edge comes first: an edge in line with a member
// then runs straight onto the frame.
// ============================================================================

import type { AsciiGraph, AsciiNode, AsciiSubgraph, Direction, GridCoord } from './graph-types.js'
import { Down, Left, Right, Up } from './graph-types.js'
import type { FrameRect } from './frame-grid.js'
import { isHook } from './frame-hooks.js'

/** The cells next to a corner are not offered: they are too close to be told from it. */
const CORNER_MARGIN = 1

/** The middle of the frame, as a cell. */
export function frameCenter(rect: FrameRect): GridCoord {
  return { x: Math.floor((rect.x0 + rect.x1) / 2), y: Math.floor((rect.y0 + rect.y1) / 2) }
}

/** The side of the frame the cell on its border lies on, or undefined for any other cell. */
export function sideOfFrameCell(rect: FrameRect, cell: GridCoord): Direction | undefined {
  const withinX = cell.x > rect.x0 && cell.x < rect.x1
  const withinY = cell.y > rect.y0 && cell.y < rect.y1
  if (withinX && cell.y === rect.y0) return Up
  if (withinX && cell.y === rect.y1) return Down
  if (withinY && cell.x === rect.x0) return Left
  if (withinY && cell.x === rect.x1) return Right
  return undefined
}

/** The distinct positions along the side that lie in line with the middle of a member box, away from the corners. */
function positionsAlong(graph: AsciiGraph, frame: AsciiSubgraph, rect: FrameRect, alongX: boolean): number[] {
  const first = (alongX ? rect.x0 : rect.y0) + CORNER_MARGIN
  const last = (alongX ? rect.x1 : rect.y1) - CORNER_MARGIN
  const middleOf = (node: AsciiNode) => (alongX ? node.gridCoord!.x : node.gridCoord!.y) + graph.block.middle
  const free = new Set(frame.nodes.filter(node => !isHook(node)).map(middleOf))
  // A line that starts on the frame line there is not entered or left by another one, unless nothing else is left
  const hooked = new Set(frame.nodes.filter(isHook).map(middleOf))
  const apart = [...free].filter(position => !hooked.has(position))
  return (apart.length > 0 ? apart : [...free]).filter(position => position > first && position < last)
}

/**
 * The docks of a side of the frame, the preferred one first: the one in line
 * with, or nearest to, one of the cells the other end of the edge faces. Of
 * equally near docks the first along the side wins, so two frames that face
 * each other agree on the same row or column.
 */
export function frameSideDocks(
  graph: AsciiGraph, frame: AsciiSubgraph, side: Direction, facing: GridCoord[],
): GridCoord[] {
  const rect = graph.frames.rectOf(frame)!
  const alongX = side === Up || side === Down
  const line = side === Up ? rect.y0 : side === Down ? rect.y1 : side === Left ? rect.x0 : rect.x1
  const goals = facing.map(cell => alongX ? cell.x : cell.y)
  const distance = (position: number) => Math.min(...goals.map(goal => Math.abs(position - goal)))
  const positions = positionsAlong(graph, frame, rect, alongX).sort((a, b) => distance(a) - distance(b) || a - b)
  return positions.map(position => alongX ? { x: position, y: line } : { x: line, y: position })
}
