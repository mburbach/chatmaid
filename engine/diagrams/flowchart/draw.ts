// ============================================================================
// ASCII renderer — drawing orchestrator
//
// Ported from AlexanderGrooff/mermaid-ascii cmd/draw.go.
// Renders the whole graph onto the canvas, phase by phase, and fills the
// role canvas for colored output.
// ============================================================================

import type { Canvas, DrawingCoord } from '../../core/types.js'
import type { AsciiGraph } from './graph-types.js'
import type { Role } from '../../core/picture.js'
import { mkCanvas, mkRoleCanvas, mergeCanvases, mergeCellsInPlace, drawnCells, setRole, type DrawnCells } from '../../core/canvas.js'
import { checkBudget } from '../../core/budget.js'
import { nodeOutline } from './draw-nodes.js'
import { drawEdgeLayers, type EdgeLayers } from './draw-edges.js'
import { drawFrameTitle, drawSubgraphBox, sortSubgraphsByDepth } from './draw-subgraphs.js'
import { fillRolesFromCanvas, fillRolesFromCanvases, fillRolesForNodeBox } from './roles.js'
import { compactPseudoStates } from './pseudo-states.js'
import { drawForkBars } from './fork-bars.js'
import { drawEdgeLabels } from './draw-labels.js'
import { drawMarginNotes, drawNotes } from './draw-notes.js'

const ZERO: DrawingCoord = { x: 0, y: 0 }

/** The Unicode characters a line is drawn with, horizontally and vertically; a junction that crosses belongs to both. */
const HORIZONTAL_LINE = new Set([...'─━┄┅┈┉╌╍┼╋╂┿╪╫'])
const VERTICAL_LINE = new Set([...'│┃┆┇┊┋╎╏┼╋╂┿╪╫'])

/**
 * The crossings of lines in a drawn graph: the cells where lines of edges, or an edge and a
 * frame, meet: a line cell with a horizontal line on both sides and a vertical one above and below
 * (a dotted line drawn over a solid one counts too, no junction character shows it). They are counted on a plane of its own that holds the
 * frames and the lines of the edges only, always drawn with Unicode characters: no text or
 * box wall can pose as a line, and a graph drawn in ASCII counts as the Unicode one does
 * (ASCII draws one line over the other and shows no junction).
 */
export function drawnCrossings(graph: AsciiGraph): number {
  const [maxX, maxY] = [graph.canvas.length - 1, (graph.canvas[0]?.length ?? 1) - 1]
  const plane: AsciiGraph = {
    ...graph, config: { ...graph.config, useAscii: false }, canvas: mkCanvas(maxX, maxY), roleCanvas: mkRoleCanvas(maxX, maxY),
  }
  drawSubgraphBorders(plane)
  const edges = drawEdgeLayers(plane)
  mergeCellsInPlace(plane.canvas, [...edges.lines, ...edges.corners, ...edges.junctions], false)
  return countCrossingCells(plane.canvas)
}

/** The cells of a plane of lines where a horizontal and a vertical line cross. */
function countCrossingCells(canvas: Canvas): number {
  const at = (x: number, y: number): string => canvas[x]?.[y] ?? ' '
  let total = 0
  for (let x = 1; x < canvas.length - 1; x++) {
    for (let y = 1; y < canvas[x]!.length - 1; y++) {
      const cell = at(x, y)
      if (!HORIZONTAL_LINE.has(cell) && !VERTICAL_LINE.has(cell)) continue
      if (HORIZONTAL_LINE.has(at(x - 1, y)) && HORIZONTAL_LINE.has(at(x + 1, y))
        && VERTICAL_LINE.has(at(x, y - 1)) && VERTICAL_LINE.has(at(x, y + 1))) total++
    }
  }
  return total
}

/** Draw subgraph borders, shallowest first (bottom layer). */
function drawSubgraphBorders(graph: AsciiGraph): void {
  const useAscii = graph.config.useAscii
  for (const sg of sortSubgraphsByDepth(graph.subgraphs)) {
    const sgCanvas = drawSubgraphBox(sg, graph)
    const offset: DrawingCoord = { x: sg.minX, y: sg.minY }
    graph.canvas = mergeCanvases(graph.canvas, offset, useAscii, sgCanvas)
    // Subgraph borders get 'border' role
    fillRolesFromCanvas(graph.roleCanvas, sgCanvas, offset, 'border')
  }
}

/** Draw node boxes. */
function drawNodeBoxes(graph: AsciiGraph): void {
  for (const node of graph.nodes) {
    if (!node.drawn && node.drawingCoord && node.drawing) {
      checkBudget()
      mergeCellsInPlace(graph.canvas, [drawnCells(node.drawing, node.drawingCoord)], graph.config.useAscii)
      // Node boxes: detect border vs text characters
      fillRolesForNodeBox(graph.roleCanvas, node.drawing, node.drawingCoord, nodeOutline(graph, node))
      node.drawn = true
    }
  }
}

/** Merge a list of layer canvases onto the graph canvas and record their role. */
function mergeLayers(graph: AsciiGraph, layers: Canvas[], role: Role): void {
  graph.canvas = mergeCanvases(graph.canvas, ZERO, graph.config.useAscii, ...layers)
  fillRolesFromCanvases(graph.roleCanvas, layers, ZERO, role)
}

/** Merge the sparse layers of edges onto the graph canvas in place and record their role. */
function mergeCellLayers(graph: AsciiGraph, layers: DrawnCells[], role: Role): void {
  mergeCellsInPlace(graph.canvas, layers, graph.config.useAscii)
  for (const { cells } of layers) for (const { x, y } of cells) setRole(graph.roleCanvas, x, y, role)
}

/**
 * Merge the edge layers in order: lines, corners, junctions, arrowheads,
 * box-start junctions, start arrowheads.
 * Note: arrowHeadStart is merged AFTER boxStart so bidirectional arrows
 * properly overwrite the box connector at the source end.
 */
function mergeEdgeLayers(graph: AsciiGraph, edges: EdgeLayers): void {
  mergeCellLayers(graph, edges.lines, 'line')
  mergeCellLayers(graph, edges.corners, 'corner')
  mergeCellLayers(graph, edges.junctions, 'junction')
  mergeCellLayers(graph, edges.arrowHeadEnds, 'arrow')
  mergeCellLayers(graph, edges.boxStarts, 'junction')
  mergeCellLayers(graph, edges.arrowHeadStarts, 'arrow')
}

/** Give the blanks inside the words of a label the role 'text', so the label is one run of text cells (see flipCanvasHorizontally). A cell that holds a line stays as it is. */
function markBlanksAsText(graph: AsciiGraph, blanks: DrawingCoord[]): void {
  for (const { x, y } of blanks) {
    if (graph.canvas[x]?.[y] === ' ') setRole(graph.roleCanvas, x, y, 'text')
  }
}

/** Draw the subgraph titles into the top frame lines, on the stretches no edge crosses. */
function drawSubgraphTitles(graph: AsciiGraph): void {
  for (const sg of graph.subgraphs) {
    if (sg.nodes.length > 0) drawFrameTitle(graph, sg)
  }
}

/**
 * Main draw function — renders the entire graph onto the canvas.
 * Drawing order matters for correct layering:
 * 1. Subgraph borders (bottom layer)
 * 2. Node boxes and the notes beside states
 * 3. Edge lines, corners, junctions, arrowheads, box-start junctions
 * 4. Compact state pseudo-states and the bars of forks and joins
 * 5. Subgraph titles, into the top frame lines
 * 6. Edge labels (top layer)
 * 7. Notes left of the first column, in a margin added to the canvas
 *
 * Also fills the roleCanvas with character roles for colored output.
 */
export function drawGraph(graph: AsciiGraph): Canvas {
  drawSubgraphBorders(graph)
  drawNodeBoxes(graph)
  drawNotes(graph)

  const edges = drawEdgeLayers(graph)
  mergeEdgeLayers(graph, edges)
  compactPseudoStates(graph)
  drawForkBars(graph)
  // The titles stand on the frame lines no edge crosses; the labels then keep off them
  drawSubgraphTitles(graph)
  // Labels last: they look for a free spot among all boxes, lines and titles
  const labels = drawEdgeLabels(graph)
  graph.lostLabels = labels.lost
  mergeLayers(graph, [labels.canvas], 'text')
  markBlanksAsText(graph, labels.blanks)
  drawMarginNotes(graph)
  return graph.canvas
}
