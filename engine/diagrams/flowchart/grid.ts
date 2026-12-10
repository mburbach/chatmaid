// ============================================================================
// ASCII renderer — grid-based layout
//
// Ported from AlexanderGrooff/mermaid-ascii cmd/graph.go + cmd/mapping_node.go.
// Places nodes on a logical grid, puts the frame lines of the subgraphs into
// it (a frame is part of the grid: a line of its own on every side and one of
// padding inside), computes column/row sizes, routes the edges, converts grid
// coordinates to character-level drawing coordinates and sets the rectangles
// of the frames from their grid lines (see frame-boxes.ts).
// ============================================================================

import type { AsciiEdge, AsciiGraph } from './graph-types.js'
import { setCanvasSizeToGrid, setRoleCanvasSizeToGrid } from '../../core/canvas.js'
import { determinePath } from './edge-routing.js'
import { labelWidthLimits, placeLabel, requestRoomRightOfLastLines } from './grid-label-sizes.js'
import { SizeRequests } from './grid-size-requests.js'
import { EdgeOccupancy, routeOwner } from './edge-occupancy.js'
import { endAnchor } from './edge-ends.js'
import { analyzeEdgeBundles, processBundles } from './edge-bundling.js'
import { computeBoxTrims } from './box-trim.js'
import { boxOrigin, drawBox } from './draw-nodes.js'
import { placeNodes } from './grid-placement.js'
import { addEdgeTracks } from './grid-tracks.js'
import { requestBoxSize, requestPathSizes } from './grid-sizes.js'
import { layoutFrameBoxes } from './frame-boxes.js'
import { insertFrameLines } from './grid-frame-lines.js'
import { requestFrameSizes, requestPadSizes } from './grid-frame-sizes.js'
import { requestTitleRoom } from './frame-titles.js'
import { requestSlotSize } from './grid-edge-slots.js'
import { requestDockLanes } from './grid-dock-sizes.js'
import { requestLoopLabelRoom } from './self-loop-sizes.js'
import { requestSideLineLabels } from './side-line-labels.js'
import { reachFrameLines } from './frame-hooks.js'
import { uncrossSideDocks } from './dock-order.js'
import { reachBarEnds } from './bar-ends.js'
import { reachBarUndersides, refuseBlockedUnderside } from './bar-undersides.js'
import { outsideInOrder, planFanOuts } from './fan-out-plan.js'
import { crossedBranches, rerouteUnbundled } from './bundle-crossings.js'
import { requestFrameNoteRoom } from './frame-notes.js'
import { planNotes, requestNoteRoom } from './note-layout.js'

/**
 * createMapping performs the full grid layout:
 * 1. Place nodes on the grid (roots, then children level by level)
 *    and put the frame lines of the subgraphs into it
 * 2. Compute column widths and row heights
 * 3. Route bundled edges, then run A* pathfinding for the others
 * 4. Convert grid coords → drawing coords, generate node box drawings
 * 5. Set the rectangles of the subgraph frames, then the canvas sizes
 */
export function createMapping(graph: AsciiGraph): void {
  const { slots, longEdges } = placeNodes(graph)
  // Bundles first: their owners decide how many tracks a gap gets
  graph.bundles = analyzeEdgeBundles(graph, longEdges)
  planFanOuts(graph)
  addEdgeTracks(graph)
  // The frames come after the tracks: a track behind the last block of a frame lies outside it
  graph.frames = insertFrameLines(graph, slots)
  // After the frame lines: they rebuild the grid, which would drop the cells kept for the notes
  planNotes(graph)

  const requests = new SizeRequests(graph)
  requestFrameSizes(requests, graph.frames)
  for (const node of graph.nodes) requestBoxSize(graph, requests, node)
  for (const slot of slots) requestSlotSize(graph, requests, slot)
  requestNoteRoom(graph, requests)
  requests.settle()

  const order = routeEdges(graph, longEdges)
  requestRoomForLines(graph, requests, order)
  // After the room for the lines: the pad lines of self edges grow by what is asked for them so far
  requestPadSizes(graph, requests)
  requestTitleRoom(graph, requests)
  requestFrameNoteRoom(graph, requests)
  requests.settle()
  graph.boxTrims = computeBoxTrims(graph)
  drawNodeBoxes(graph)

  layoutFrameBoxes(graph)
  setCanvasSizeToGrid(graph.canvas, graph.columnWidth, graph.rowHeight)
  setRoleCanvasSizeToGrid(graph.roleCanvas, graph.columnWidth, graph.rowHeight)
}

/** Route all edges (bundled ones through junction points, the rest via A*). Returns the order they were routed in. */
function routeEdges(graph: AsciiGraph, longEdges: Set<AsciiEdge>): AsciiEdge[] {
  // Edges of different owners must not share cells: remember what is routed
  const occupancy = new EdgeOccupancy(graph.fineLines)
  processBundles(graph, occupancy)

  const order = outsideInOrder(routingOrder(graph, longEdges))
  for (const edge of order) {
    // Skip edges that were already routed as part of a bundle
    const routedInBundle = edge.bundle && edge.path.length > 0
    if (!routedInBundle) {
      determinePath(graph, edge, occupancy)
      if (refuseBlockedUnderside(graph, edge)) determinePath(graph, edge, occupancy)
      occupancy.record(routeOwner(edge, edge.path[0]), edge.path)
      graph.fineLines.useLinesOf(edge.path)
    }
  }
  rerouteUnbundled(graph)
  uncrossSideDocks(graph)
  reachBarEnds(graph)
  reachBarUndersides(graph)
  reachFrameLines(graph)
  graph.crossedBranches = crossedBranches(graph)
  return order
}

/**
 * Ask for the room the routed edges need, then settle all of it at once.
 * The docks a box offers depend on its shape only (see node-docks.ts), so the
 * room asked for here cannot change the routes.
 */
function requestRoomForLines(graph: AsciiGraph, requests: SizeRequests, order: AsciiEdge[]): void {
  const borders = nodeBorderColumns(graph)
  const limits = labelWidthLimits(graph)
  for (const edge of order) {
    requestPathSizes(graph, requests, edge.path)
    placeLabel(graph, requests, edge, borders, limits)
  }
  requestDockLanes(graph, requests)
  requestLoopLabelRoom(graph, requests)
  requestRoomRightOfLastLines(graph, requests)
  requestSideLineLabels(graph, requests)
  requests.settle()
}

/**
 * The order in which the edges are routed. Self edges first: their sides are
 * fixed, the others can still walk around them. Then the edges that skip
 * ranks: they have their lane through the slots and should get the docks in
 * line with it. Edges against the flow come last, so an edge and its reverse
 * leave the straight way to the one with the flow. Otherwise in their order.
 */
function routingOrder(graph: AsciiGraph, longEdges: Set<AsciiEdge>): AsciiEdge[] {
  const flow = graph.config.graphDirection === 'LR' ? 'x' : 'y'
  const group = (edge: AsciiEdge) => {
    if (edge.from === edge.to) return 0
    if (longEdges.has(edge)) return 1
    return endAnchor(graph, edge, false)[flow] < endAnchor(graph, edge, true)[flow] ? 3 : 2
  }
  return [...graph.edges].sort((a, b) => group(a) - group(b))
}

/** Columns that hold the left or right border of a node box, with the side away from the box (-1 left, +1 right). */
function nodeBorderColumns(graph: AsciiGraph): Map<number, number> {
  const columns = new Map<number, number>()
  for (const node of graph.nodes) {
    columns.set(node.gridCoord!.x, -1)
    columns.set(node.gridCoord!.x + graph.block.last, 1)
  }
  return columns
}

/** Convert grid coords → drawing coords and generate the box drawing of every node. */
function drawNodeBoxes(graph: AsciiGraph): void {
  for (const node of graph.nodes) {
    node.drawingCoord = boxOrigin(graph, node)
    node.drawing = drawBox(node, graph)
  }
}
