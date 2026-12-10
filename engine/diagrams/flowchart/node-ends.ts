// ============================================================================
// ASCII renderer — where an edge meets the wall of a node
//
// An edge reaches the box of a node on the border of its bounding box. On a
// box with straight walls that is the wall itself. On a slanted shape (see
// shapes/outline.ts) the wall of a row on the left or right side stands
// further in, so the line goes on inside the bounding box up to the wall:
//
//   ───────►╱ Para ╱       ────►    Hex    >       ──────► Fahne │
//   ╲ ... the cells between the border and the wall are `extension`
//
// An arrowhead stands in the cell right before the wall. On the pointed tip
// of a hexagon or flag it takes the place of the tip. A line that leaves the
// box starts right after the wall; a junction character (├ ┤) is drawn only on
// a straight wall. Everything that draws an end of an edge on a node asks here,
// so the rules are in one place (single edges, bundles, bidirectional ends).
// ============================================================================

import type { DrawingCoord } from '../../core/types.js'
import type { CellLayer } from '../../core/cell-layer.js'
import type { AsciiEdge, AsciiEdgeStyle, AsciiGraph, AsciiNode, Direction } from './graph-types.js'
import { Left, Right, dirEquals } from './graph-types.js'
import { endFrame, sideOfEndCell } from './edge-ends.js'
import { boxOrigin, nodeOutline } from './draw-nodes.js'
import { LINE_CHARS } from './draw-lines.js'
import { wallOf, type WallSide } from './shapes/outline.js'
import type { GridCoord } from './graph-types.js'
import { gridToDrawingCoord } from './grid-coords.js'

/** What an edge end does at its node, in drawing coordinates. */
export interface NodeEnd {
  /** Cells of the line inside the bounding box, from the border cell on up to the wall; empty if the wall is on the border. */
  extension: DrawingCoord[]
  /** Where an arrowhead pointing into the node stands, or undefined where it stands as at a plain wall (the cell before the border). */
  head: DrawingCoord | undefined
  /** The cell of the junction character (├ ┤ ┬ ┴), or undefined where the wall must stay as it is. */
  junction: DrawingCoord | undefined
}

/** An end at a plain wall: no extension, the junction on the border cell. */
export function plainEnd(border: DrawingCoord): NodeEnd {
  return { extension: [], head: undefined, junction: border }
}

/** The cells from the border cell inward over `count` columns: to the right of a left border, to the left of a right one. */
function cellsFrom(border: DrawingCoord, towards: 1 | -1, count: number): DrawingCoord[] {
  return Array.from({ length: count }, (_, i) => ({ x: border.x + towards * i, y: border.y }))
}

/** The end of an edge on the left or right side of the node, at the border cell `border` of the bounding box. */
function sideEnd(graph: AsciiGraph, node: AsciiNode, side: Direction, border: DrawingCoord): NodeEnd {
  const outline = nodeOutline(graph, node)
  const row = border.y - boxOrigin(graph, node).y
  if (row < 0 || row >= outline.height) return plainEnd(border)
  const wallSide: WallSide = dirEquals(side, Left) ? 'left' : 'right'
  const wall = wallOf(outline, row, wallSide)
  const inset = wallSide === 'left' ? wall.x : outline.width - 1 - wall.x
  const towards = dirEquals(side, Left) ? 1 : -1
  const extension = cellsFrom(border, towards, inset)
  const wallCell = { x: border.x + towards * inset, y: border.y }
  const head = wall.kind === 'tip' ? wallCell : inset > 0 ? extension[inset - 1] : undefined
  return { extension, head, junction: wall.kind === 'straight' && inset === 0 ? border : undefined }
}

/** The end of an edge on `side` of the node, at the border cell `border` of its bounding box. */
export function nodeEnd(graph: AsciiGraph, node: AsciiNode, side: Direction | undefined, border: DrawingCoord): NodeEnd {
  const onSide = side !== undefined && (dirEquals(side, Left) || dirEquals(side, Right))
  return onSide ? sideEnd(graph, node, side, border) : plainEnd(border)
}

/** The end of an edge at the dock `cell` of its start or end: a frame end is plain, a node end follows its walls. */
export function edgeEnd(graph: AsciiGraph, edge: AsciiEdge, leaving: boolean, cell: GridCoord, border?: DrawingCoord): NodeEnd {
  const at = border ?? gridToDrawingCoord(graph, cell)
  if (endFrame(edge, leaving)) return plainEnd(at)
  return nodeEnd(graph, leaving ? edge.from : edge.to, sideOfEndCell(graph, edge, leaving, cell), at)
}

/** Draw the line cells of an end's extension in the character set of the edge style. */
export function drawExtension(graph: AsciiGraph, layer: CellLayer, end: NodeEnd, style: AsciiEdgeStyle): void {
  const chars = LINE_CHARS[style].h
  const char = graph.config.useAscii ? chars.ascii : chars.unicode
  for (const { x, y } of end.extension) layer.set(x, y, char)
}
