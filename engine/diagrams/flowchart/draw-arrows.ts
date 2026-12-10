// ============================================================================
// ASCII renderer — arrows
//
// Ported from AlexanderGrooff/mermaid-ascii cmd/arrow.go.
// Draws a complete edge between two nodes as separate layers: path lines,
// box-start junction, arrowheads and corners. Labels come last (draw-labels.ts).
// ============================================================================

import type { DrawingCoord } from '../../core/types.js'
import type { GridCoord, Direction, AsciiGraph, AsciiEdge, AsciiEdgeStyle } from './graph-types.js'
import { Up, Down, Left, Right, UpperLeft, UpperRight, LowerLeft, LowerRight, Middle, drawingCoordEquals, dirEquals } from './graph-types.js'
import { endShape } from './edge-ends.js'
import { CellLayer } from '../../core/cell-layer.js'
import { determineDirection } from './edge-routing.js'
import { gridToDrawingCoord } from './grid-coords.js'
import { drawLine } from './draw-lines.js'
import { drawCorners } from './draw-corners.js'
import { drawArrowHead, boxStartChar, boxEndChar } from './draw-arrowheads.js'
import { drawExtension, edgeEnd, type NodeEnd } from './node-ends.js'

/** The layers of one drawn edge, in this order: path, boxStart, arrowHeadEnd, arrowHeadStart, corners. */
export type EdgeLayerSet = [CellLayer, CellLayer, CellLayer, CellLayer, CellLayer]

/** Opposite direction pairs, for bidirectional arrow start heads. */
const OPPOSITES: ReadonlyArray<readonly [Direction, Direction]> = [
  [Up, Down], [Down, Up], [Left, Right], [Right, Left],
  [UpperLeft, LowerRight], [UpperRight, LowerLeft],
  [LowerLeft, UpperRight], [LowerRight, UpperLeft],
]

/** Reverse a direction (for bidirectional arrow start heads). */
function reverseDirection(dir: Direction): Direction {
  const pair = OPPOSITES.find(([d]) => dirEquals(dir, d))
  return pair ? pair[1] : Middle
}

/**
 * Draw a complete arrow (edge) between two nodes.
 * Returns 5 separate layers for layered compositing:
 * [path, boxStart, arrowHeadEnd, arrowHeadStart, corners]
 *
 * Supports bidirectional arrows via edge.startEnd and edge.endEnd.
 */
export function drawArrow(graph: AsciiGraph, edge: AsciiEdge): EdgeLayerSet {
  if (edge.path.length === 0) {
    const empty = CellLayer.over(graph.canvas)
    return [empty, empty, empty, empty, empty]
  }

  const [pathLayer, linesDrawn, lineDirs] = drawPath(graph, edge.path, edge.style)
  const start = edgeEnd(graph, edge, true, edge.path[0]!)
  const end = edgeEnd(graph, edge, false, edge.path[edge.path.length - 1]!)
  drawExtension(graph, pathLayer, start, edge.style)
  drawExtension(graph, pathLayer, end, edge.style)
  const boxStartLayer = drawBoxStart(graph, edge.path, start.junction, endShape(edge, true))
  drawBoxEndOnto(boxStartLayer, graph, edge, edge.path, end.junction)
  const arrowHeadEndLayer = drawEndArrowHead(graph, edge, linesDrawn, lineDirs, end)
  const arrowHeadStartLayer = drawStartArrowHead(graph, edge, start, linesDrawn, lineDirs)
  const cornersLayer = drawCorners(graph, edge.path)

  return [pathLayer, boxStartLayer, arrowHeadEndLayer, arrowHeadStartLayer, cornersLayer]
}

/** Draw the end mark (arrowhead, cross or circle), unless the edge has no end. */
function drawEndArrowHead(
  graph: AsciiGraph, edge: AsciiEdge, linesDrawn: DrawingCoord[][], lineDirs: Direction[], end: NodeEnd,
): CellLayer {
  if (edge.endEnd === 'none') return CellLayer.over(graph.canvas)
  return drawArrowHead(
    graph,
    end.head ? [end.head] : linesDrawn[linesDrawn.length - 1]!,
    lineDirs[lineDirs.length - 1]!,
    edge.endEnd,
  )
}

/**
 * Draw the start arrowhead for bidirectional edges.
 * It sits on the box border at the dock cell, pointing into the source node;
 * at a slanted wall it stands right before the wall (see node-ends.ts).
 */
function drawStartArrowHead(
  graph: AsciiGraph, edge: AsciiEdge, start: NodeEnd, linesDrawn: DrawingCoord[][], lineDirs: Direction[],
): CellLayer {
  if (edge.startEnd === 'none' || linesDrawn.length === 0) return CellLayer.over(graph.canvas)

  // A synthetic line ending at the head cell (the dock cell on a plain wall), for drawArrowHead
  const syntheticLine: DrawingCoord[] = [linesDrawn[0]![0]!, start.head ?? gridToDrawingCoord(graph, edge.path[0]!)]
  return drawArrowHead(graph, syntheticLine, reverseDirection(lineDirs[0]!), edge.startEnd)
}

/**
 * Draw the path lines for an edge.
 * Returns the layer, the coordinates drawn for each segment, and the direction of each segment.
 */
function drawPath(
  graph: AsciiGraph,
  path: GridCoord[],
  style: AsciiEdgeStyle = 'solid',
): [CellLayer, DrawingCoord[][], Direction[]] {
  const layer = CellLayer.over(graph.canvas)
  let previousCoord = path[0]!
  const linesDrawn: DrawingCoord[][] = []
  const lineDirs: Direction[] = []

  for (let i = 1; i < path.length; i++) {
    const nextCoord = path[i]!
    const prevDC = gridToDrawingCoord(graph, previousCoord)
    const nextDC = gridToDrawingCoord(graph, nextCoord)

    if (drawingCoordEquals(prevDC, nextDC)) {
      previousCoord = nextCoord
      continue
    }

    const dir = determineDirection(previousCoord, nextCoord)
    const segment = drawLine(layer, prevDC, nextDC, 1, -1, graph.config.useAscii, style)
    if (segment.length === 0) segment.push(prevDC)
    linesDrawn.push(segment)
    lineDirs.push(dir)
    previousCoord = nextCoord
  }

  return [layer, linesDrawn, lineDirs]
}

/**
 * Draw the junction character where an edge exits the source node's box.
 * Only applies to Unicode mode (ASCII mode just uses the line characters).
 * Skips drawing for state pseudo-states which have their own visual borders,
 * and where the wall is slanted (`dock` undefined, see node-ends.ts).
 * The connector sits on the dock cell, which is the box border: a first step of
 * one character draws no line point, so it must not be derived from the line.
 */
export function drawBoxStart(
  graph: AsciiGraph,
  path: GridCoord[],
  dock: DrawingCoord | undefined,
  sourceShape: string,
): CellLayer {
  const layer = CellLayer.over(graph.canvas)
  if (graph.config.useAscii || !dock) return layer

  // Skip box start connectors for state pseudo-states (they have their own bordered design)
  if (sourceShape === 'state-start' || sourceShape === 'state-end') {
    return layer
  }

  const char = boxStartChar(determineDirection(path[0]!, path[1]!))
  if (char !== undefined) layer.set(dock.x, dock.y, char)
  return layer
}

/**
 * Draw the connector where an edge without end mark meets the target box or
 * frame, like drawBoxStart does at the source. Edges with an arrowhead, cross
 * or circle get none. The character is put onto `layer` (the box-start layer).
 */
export function drawBoxEndOnto(
  layer: CellLayer, graph: AsciiGraph, edge: AsciiEdge, path: GridCoord[], dock: DrawingCoord | undefined,
): void {
  if (!dock || edge.endEnd !== 'none' || graph.config.useAscii || path.length < 2) return
  if (isStateMark(endShape(edge, false))) return
  const char = boxEndChar(determineDirection(path[path.length - 2]!, path[path.length - 1]!))
  if (char !== undefined) layer.set(dock.x, dock.y, char)
}

function isStateMark(shape: string): boolean {
  return shape === 'state-start' || shape === 'state-end'
}
