// ============================================================================
// ASCII renderer — bundled edges
//
// Ported from AlexanderGrooff/mermaid-ascii cmd/draw.go + cmd/arrow.go.
// Parallel links (A & B --> C): each edge has its own segment to a junction,
// and the bundle has one shared path from the junction to the shared node.
// ============================================================================

import type { DrawingCoord } from '../../core/types.js'
import type { GridCoord, Direction, AsciiGraph, AsciiEdge, AsciiNode, AsciiEdgeStyle, EdgeBundle } from './graph-types.js'
import type { EdgeEnd } from './types.js'
import { Up, Down, Left, Right, dirEquals, drawingCoordEquals } from './graph-types.js'
import { CellLayer } from '../../core/cell-layer.js'
import { determineDirection } from './edge-routing.js'
import { gridToDrawingCoord } from './grid-coords.js'
import { endFrame, endShape } from './edge-ends.js'
import { getNodeAttachmentPoint } from './draw-nodes.js'
import { isHook } from './frame-hooks.js'
import { drawLine } from './draw-lines.js'
import { drawCornersOnto } from './draw-corners.js'
import { drawBundleHeadAt, boxStartChar } from './draw-arrowheads.js'
import { drawBoxStart, drawBoxEndOnto, type EdgeLayerSet } from './draw-arrows.js'
import { drawExtension, edgeEnd, type NodeEnd } from './node-ends.js'

/** Direction a bundled edge enters its target / shared node: from above (TD) or left (LR). */
function entryDirection(graph: AsciiGraph): Direction {
  return graph.config.graphDirection === 'TD' ? Up : Left
}

/** Direction a shared path leaves its source node: downwards (TD) or rightwards (LR). */
function exitDirection(graph: AsciiGraph): Direction {
  return graph.config.graphDirection === 'TD' ? Down : Right
}

/**
 * Draw the segments of a path between consecutive points. Always skips both
 * endpoints of every segment (offset 1, -1), matching non-bundled drawPath.
 * This leaves endpoint characters to corner/junction/boxStart layers,
 * preventing line characters from corrupting them via mergeJunctions.
 */
function drawPathSegments(
  graph: AsciiGraph, layer: CellLayer, drawingPath: DrawingCoord[], style: AsciiEdgeStyle,
): void {
  for (let i = 1; i < drawingPath.length; i++) {
    const from = drawingPath[i - 1]!
    const to = drawingPath[i]!
    if (!drawingCoordEquals(from, to)) {
      drawLine(layer, from, to, 1, -1, graph.config.useAscii, style)
    }
  }
}

/**
 * Draw a single edge's segment in a bundle (source → junction for fan-in,
 * junction → target for fan-out).
 *
 * Returns the same tuple format as drawArrow for consistency.
 */
export function drawBundledEdgeSegment(
  graph: AsciiGraph,
  edge: AsciiEdge,
  bundle: EdgeBundle,
): EdgeLayerSet {
  const empty = CellLayer.over(graph.canvas)

  if (!edge.pathToJunction || edge.pathToJunction.length === 0) {
    return [empty, empty, empty, empty, empty]
  }

  const drawingPath = edgeSegmentDrawingPath(graph, edge, bundle)

  const nodeSide = segmentNodeEnd(graph, edge, bundle, drawingPath)
  const pathLayer = CellLayer.over(graph.canvas)
  drawPathSegments(graph, pathLayer, drawingPath, edge.style)
  drawExtension(graph, pathLayer, nodeSide, edge.style)

  const cornersLayer = CellLayer.over(graph.canvas)
  drawCornersOnto(cornersLayer, graph, edge.pathToJunction)

  const boxStartLayer = drawBundleBoxStart(graph, edge, bundle, nodeSide)
  if (bundle.type === 'fan-out') {
    drawBoxEndOnto(boxStartLayer, graph, edge, edge.pathToJunction, nodeSide.junction)
  }

  return [pathLayer, boxStartLayer, empty, empty, cornersLayer]
}

/** The end of an edge segment at its node: the start of a fan-in segment, the end of a fan-out one. */
function segmentNodeEnd(graph: AsciiGraph, edge: AsciiEdge, bundle: EdgeBundle, drawingPath: DrawingCoord[]): NodeEnd {
  const path = edge.pathToJunction!
  const leaving = bundle.type === 'fan-in'
  const at = leaving ? 0 : path.length - 1
  return edgeEnd(graph, edge, leaving, path[at]!, drawingPath[at]!)
}

/** True for a side facing up or down, where a path docks at a column of the border. */
function isVertical(dir: Direction): boolean {
  return dirEquals(dir, Up) || dirEquals(dir, Down)
}

/**
 * Where a path touches its end: the dock cell on the line of a frame, else the box border of a node.
 * Along the border the dock lane decides (as for single edges), the border itself fixes the other axis.
 */
function endPoint(
  graph: AsciiGraph, edge: AsciiEdge, leaving: boolean, cell: GridCoord, dir: Direction,
): DrawingCoord {
  const dock = gridToDrawingCoord(graph, cell)
  if (endFrame(edge, leaving) || (leaving && isHook(edge.from))) return dock
  const border = getNodeAttachmentPoint(graph, leaving ? edge.from : edge.to, dir)
  return isVertical(dir) ? { x: dock.x, y: border.y } : { x: border.x, y: dock.y }
}

/**
 * Convert an edge's pathToJunction to drawing coords.
 * For fan-in: first point is at the source end (node border or frame line).
 * For fan-out: last point is at the target end (node border or frame line).
 */
function edgeSegmentDrawingPath(
  graph: AsciiGraph, edge: AsciiEdge, bundle: EdgeBundle,
): DrawingCoord[] {
  const path = edge.pathToJunction!
  return path.map((gc, idx) => {
    if (bundle.type === 'fan-in' && idx === 0) {
      return endPoint(graph, edge, true, gc, edge.startDir)
    }
    if (bundle.type === 'fan-out' && idx === path.length - 1) {
      return endPoint(graph, edge, false, gc, edge.endDir)
    }
    return gridToDrawingCoord(graph, gc)
  })
}

/**
 * Draw the box start connector (for fan-in, from source node).
 * The connector is placed at the first point coordinate (box border position)
 * since we use offsets 1,-1 for drawLine, the line starts one step past this point.
 * A slanted wall gets none (see node-ends.ts).
 */
function drawBundleBoxStart(
  graph: AsciiGraph, edge: AsciiEdge, bundle: EdgeBundle, start: NodeEnd,
): CellLayer {
  const layer = CellLayer.over(graph.canvas)
  const path = edge.pathToJunction!
  if (bundle.type !== 'fan-in' || path.length < 2 || graph.config.useAscii || !start.junction) return layer

  const char = boxStartChar(determineDirection(path[0]!, path[1]!))
  if (char !== undefined) layer.set(start.junction.x, start.junction.y, char)
  return layer
}

/**
 * Draw the shared path segment of a bundle (junction → target for fan-in,
 * source → junction for fan-out).
 */
export function drawBundleSharedPath(graph: AsciiGraph, bundle: EdgeBundle): [CellLayer, CellLayer] {
  const pathLayer = CellLayer.over(graph.canvas)
  const cornersLayer = CellLayer.over(graph.canvas)

  if (bundle.sharedPath.length < 2) {
    return [pathLayer, cornersLayer]
  }

  const style = bundle.edges[0]?.style ?? 'solid'
  drawPathSegments(graph, pathLayer, sharedDrawingPath(graph, bundle), style)
  drawExtension(graph, pathLayer, sharedNodeEnd(graph, bundle), style)
  drawCornersOnto(cornersLayer, graph, bundle.sharedPath)

  return [pathLayer, cornersLayer]
}

/**
 * Draw the connector where the shared path of a fan-out bundle leaves its
 * source, like drawArrow does for a single edge. Fan-in bundles draw their source
 * connectors per edge (drawBundleBoxStart) and the target one in drawBundleTargetBoxEnd.
 */
export function drawBundleSourceBoxStart(graph: AsciiGraph, bundle: EdgeBundle): CellLayer {
  const path = bundle.sharedPath
  if (bundle.type !== 'fan-out' || path.length < 2) return CellLayer.over(graph.canvas)
  return drawBoxStart(graph, path, sharedNodeEnd(graph, bundle).junction, endShape(bundle.edges[0]!, true))
}

/**
 * Connector where the shared path of a fan-in bundle without end mark meets the target.
 * `bundle.edges[0]` is enough because all edges of a bundle share the same end (edge-bundling.ts).
 */
export function drawBundleTargetBoxEnd(graph: AsciiGraph, bundle: EdgeBundle): CellLayer {
  const path = bundle.sharedPath
  if (bundle.type !== 'fan-in' || path.length < 2) return CellLayer.over(graph.canvas)
  const layer = CellLayer.over(graph.canvas)
  drawBoxEndOnto(layer, graph, bundle.edges[0]!, path, sharedNodeEnd(graph, bundle).junction)
  return layer
}

/** The end of the shared path of a bundle at its node: the source of a fan-out bundle, the target of a fan-in one. */
function sharedNodeEnd(graph: AsciiGraph, bundle: EdgeBundle): NodeEnd {
  const path = bundle.sharedPath
  const leaving = bundle.type === 'fan-out'
  const at = leaving ? 0 : path.length - 1
  return edgeEnd(graph, bundle.edges[0]!, leaving, path[at]!, sharedDrawingPath(graph, bundle)[at]!)
}

/**
 * Convert a bundle's shared path to drawing coords.
 * For fan-in: last point is at the target end (node border or frame line, entry from above/left).
 * For fan-out: first point is at the source end (node border or frame line, exit going down/right).
 */
function sharedDrawingPath(graph: AsciiGraph, bundle: EdgeBundle): DrawingCoord[] {
  const path: GridCoord[] = bundle.sharedPath
  return path.map((gc, idx) => {
    if (bundle.type === 'fan-in' && idx === path.length - 1) {
      return endPoint(graph, bundle.edges[0]!, false, gc, entryDirection(graph))
    }
    if (bundle.type === 'fan-out' && idx === 0) {
      return endPoint(graph, bundle.edges[0]!, true, gc, exitDirection(graph))
    }
    return gridToDrawingCoord(graph, gc)
  })
}

/**
 * Draw an end mark 1 char outside the target end (node border or frame line), an arrowhead pointing
 * along the last segment of `path`. Nothing for an edge without end. This
 * matches non-bundled edges where drawPath uses offsetTo=-1 and the mark sits
 * at the last drawn point.
 */
function drawEntryArrowhead(
  graph: AsciiGraph, path: GridCoord[], edge: AsciiEdge, end: EdgeEnd,
): CellLayer {
  if (end === 'none') return CellLayer.over(graph.canvas)
  const lastIdx = path.length - 1
  const dir = determineDirection(path[lastIdx - 1]!, path[lastIdx]!)

  const border = endPoint(graph, edge, false, path[lastIdx]!, entryDirection(graph))
  const head = edgeEnd(graph, edge, false, path[lastIdx]!, border).head
  // Offset 1 char away from the node border or frame line so the arrowhead sits outside
  const dc = head ?? (graph.config.graphDirection === 'TD' ? { x: border.x, y: border.y - 1 } : { x: border.x - 1, y: border.y })

  return drawBundleHeadAt(graph, dc, dir, end)
}

/** Draw the arrowhead for a fan-in bundle (single arrowhead at the shared target). */
export function drawBundleArrowhead(graph: AsciiGraph, bundle: EdgeBundle): CellLayer {
  if (bundle.sharedPath.length < 2) return CellLayer.over(graph.canvas)
  return drawEntryArrowhead(graph, bundle.sharedPath, bundle.edges[0]!, bundle.edges[0]!.endEnd)
}

/** Draw the arrowhead for a single edge in a fan-out bundle. */
export function drawBundledEdgeArrowhead(graph: AsciiGraph, edge: AsciiEdge): CellLayer {
  if (!edge.pathToJunction || edge.pathToJunction.length < 2) return CellLayer.over(graph.canvas)
  return drawEntryArrowhead(graph, edge.pathToJunction, edge, edge.endEnd)
}
