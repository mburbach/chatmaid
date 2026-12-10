// ============================================================================
// ASCII renderer — edge layers
//
// Ported from AlexanderGrooff/mermaid-ascii cmd/draw.go.
// Draws every edge into separate layers, one list per layer, so the
// orchestrator can merge the layers in a fixed order.
// ============================================================================

import type { DrawnCells } from '../../core/canvas.js'
import type { CellLayer } from '../../core/cell-layer.js'
import { checkBudget } from '../../core/budget.js'
import type { AsciiGraph, AsciiEdge, EdgeBundle } from './graph-types.js'
import { drawArrow } from './draw-arrows.js'
import {
  drawBundledEdgeSegment, drawBundleSharedPath, drawBundleArrowhead, drawBundledEdgeArrowhead, drawBundleSourceBoxStart,
  drawBundleTargetBoxEnd,
} from './draw-bundles.js'
import { drawJunctionCharacter } from './draw-junctions.js'

/** The drawn cells of all edges, one list per edge, grouped by layer. A layer is sparse: its size does not grow with the picture. */
export interface EdgeLayers {
  lines: DrawnCells[]
  corners: DrawnCells[]
  arrowHeadEnds: DrawnCells[]
  arrowHeadStarts: DrawnCells[]
  boxStarts: DrawnCells[]
  junctions: DrawnCells[]
}

/** Draw all edges, with bundles drawn once per bundle. */
export function drawEdgeLayers(graph: AsciiGraph): EdgeLayers {
  const layers: EdgeLayers = {
    lines: [], corners: [], arrowHeadEnds: [], arrowHeadStarts: [],
    boxStarts: [], junctions: [],
  }

  // Track which bundles have been processed (to draw shared paths only once)
  const processedBundles = new Set<EdgeBundle>()

  for (const edge of graph.edges) {
    checkBudget()
    if (edge.bundle && edge.pathToJunction) {
      addBundledEdge(graph, layers, edge, edge.bundle, processedBundles)
    } else {
      addPlainEdge(graph, layers, edge)
    }
  }
  return layers
}

/** Keep only the drawn cells of a layer. */
function addLayer(layer: DrawnCells[], drawn: CellLayer): void {
  layer.push(drawn.cells())
}

/** Non-bundled edge: use standard drawing. */
function addPlainEdge(graph: AsciiGraph, layers: EdgeLayers, edge: AsciiEdge): void {
  const [pathC, boxStartC, arrowHeadEndC, arrowHeadStartC, cornersC] = drawArrow(graph, edge)
  addLayer(layers.lines, pathC)
  addLayer(layers.corners, cornersC)
  addLayer(layers.arrowHeadEnds, arrowHeadEndC)
  addLayer(layers.arrowHeadStarts, arrowHeadStartC)
  addLayer(layers.boxStarts, boxStartC)
}

/** Bundled edge: its own segment, then the shared parts of its bundle, then its fan-out arrowhead. */
function addBundledEdge(
  graph: AsciiGraph, layers: EdgeLayers, edge: AsciiEdge, bundle: EdgeBundle,
  processedBundles: Set<EdgeBundle>,
): void {
  // This edge's individual path (source → junction for fan-in, junction → target for fan-out)
  const [pathC, boxStartC, , , cornersC] = drawBundledEdgeSegment(graph, edge, bundle)
  addLayer(layers.lines, pathC)
  addLayer(layers.corners, cornersC)
  addLayer(layers.boxStarts, boxStartC)

  // The bundle's shared path, arrowhead and junction only once
  if (!processedBundles.has(bundle)) {
    processedBundles.add(bundle)
    addSharedBundleParts(graph, layers, bundle)
  }

  // For fan-out bundles, draw arrowhead at each target
  if (bundle.type === 'fan-out') {
    addLayer(layers.arrowHeadEnds, drawBundledEdgeArrowhead(graph, edge))
  }
}

/** The parts of a bundle shared by its edges: shared path, fan-in arrowhead and fan-in box end, fan-out box start, junction. */
function addSharedBundleParts(graph: AsciiGraph, layers: EdgeLayers, bundle: EdgeBundle): void {
  // Shared path (junction → target for fan-in, source → junction for fan-out)
  const [sharedPathC, sharedCornersC] = drawBundleSharedPath(graph, bundle)
  addLayer(layers.lines, sharedPathC)
  addLayer(layers.corners, sharedCornersC)

  // Arrowhead at target for fan-in (once for all edges in bundle)
  if (bundle.type === 'fan-in') {
    addLayer(layers.arrowHeadEnds, drawBundleArrowhead(graph, bundle))
  }

  addLayer(layers.boxStarts, drawBundleSourceBoxStart(graph, bundle))
  addLayer(layers.boxStarts, drawBundleTargetBoxEnd(graph, bundle))
  addLayer(layers.junctions, drawJunctionCharacter(graph, bundle))
}
