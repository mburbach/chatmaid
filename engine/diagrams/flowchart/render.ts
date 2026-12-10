// Draws flowcharts and state diagrams. The two kinds differ only in their
// parser. Both produce a MermaidGraph, which then goes through the same steps:
// place the nodes on a grid, find the edge paths, draw.

import { canvasToPicture } from '../../core/canvas.js'
import { noteEdgeCount, RenderLimitError } from '../../core/budget.js'
import type { DiagramType, RenderConfig } from '../../core/types.js'
import type { Picture } from '../../core/picture.js'
import { sourceLines } from '../../core/source-lines.js'
import { withReversedLabelLines } from './bt-label-order.js'
import { budgetLeftMs, budgetNow } from '../../core/budget.js'
import { edgesToBlame } from './label-blame.js'
import { growthPaysOff } from './crossing-retry.js'
import { convertToAsciiGraph } from './converter.js'
import { drawGraph, drawnCrossings } from './draw.js'
import { createMapping } from './grid.js'
import type { AsciiGraph, LayoutConfig } from './graph-types.js'
import { flipForBottomToTop, flipForRightToLeft } from './direction-flip.js'
import type { MirrorAxis } from './shapes/outline.js'
import { parseFlowchart } from './parse-flowchart.js'
import { parseStateDiagram } from './parse-state.js'
import type { MermaidGraph } from './types.js'

/** The axis the picture of a direction is mirrored along after drawing. */
const MIRROR_OF: Partial<Record<string, MirrorAxis>> = { RL: 'x', BT: 'y' }

/** Spacing of the grid, without the direction (that comes from the diagram). */
const DEFAULT_LAYOUT = { paddingX: 5, paddingY: 5, boxBorderPadding: 1 } as const

/**
 * The layout configuration of a graph. The grid knows only LR and TD. BT is
 * laid out as TD and flipped vertically after drawing, RL is laid out as LR
 * and flipped horizontally (see direction-flip.ts).
 */
export function layoutConfigFor(graph: MermaidGraph, config: RenderConfig): LayoutConfig {
  const graphDirection = graph.direction === 'LR' || graph.direction === 'RL' ? 'LR' : 'TD'
  return { ...config, ...DEFAULT_LAYOUT, graphDirection, mirror: MIRROR_OF[graph.direction] ?? null }
}

/** The source lines of the text; a diagram without any is an error. */
function nonEmptyLines(text: string): string[] {
  const lines = sourceLines(text)
  if (lines.length === 0) throw new Error('Empty mermaid diagram')
  return lines
}

/** Lay the graph out and draw it; the graph keeps the drawing on its canvas. */
function layoutAndDraw(parsed: MermaidGraph, config: LayoutConfig): AsciiGraph {
  const graph = convertToAsciiGraph(parsed, config)
  createMapping(graph)
  drawGraph(graph)
  return graph
}

/**
 * The result of an extra step on top of a finished layout, or undefined if the step ran out of
 * budget or picture size (a RenderLimitError): the finished layout must not be lost to that.
 * Other errors are not swallowed.
 */
function unlessLimitHit<T>(step: () => T | undefined): T | undefined {
  try {
    return step()
  } catch (error) {
    if (error instanceof RenderLimitError) return undefined
    throw error
  }
}

/**
 * Lay the graph out and draw it. A label finds its spot only when the picture is
 * drawn, and a route that the second search for fewer crossings (see crossing-retry.ts)
 * moved can take the line of a foreign label. If that left a label without a spot,
 * the graph is laid out once more with the second search off for the edges to blame
 * (see edgesToBlame), and the result is kept if it loses fewer labels. Without such
 * an edge, or if the time left would not cover a second run, it is laid out once.
 */
function layoutKeepingLabels(parsed: MermaidGraph, config: LayoutConfig): AsciiGraph {
  const started = budgetNow()
  const graph = layoutAndDraw(parsed, config)
  const blamed = edgesToBlame(graph)
  if (blamed.size === 0 || budgetLeftMs() < budgetNow() - started) return graph
  const again = unlessLimitHit(() => layoutAndDraw(parsed, { ...config, noCrossingRetry: blamed }))
  if (!again || again.lostLabels.length >= graph.lostLabels.length) return graph
  // The first layout tried the second search with every edge: its refusal of growth stands
  again.refusedGrowth ||= graph.refusedGrowth
  return again
}

/**
 * Lay the graph out as layoutKeepingLabels does. If the second search for fewer
 * crossings gave up on an edge because a dock would have made a box grow, the graph
 * is laid out once more with that growth allowed (see LayoutConfig.retryGrowth). The
 * picture with growth is kept only if it loses no more labels and saves crossings that
 * are worth the size it gains (see growthPaysOff); otherwise the picture without growth stays.
 * The second layout is one run, no label repair of its own, and starts only if the time
 * left covers what the first layout took, label repair included (see layoutKeepingLabels):
 * so the budget is never spent on a layout that the time measured does not cover, and the
 * picture depends on the clock only at this one check, as the label repair does.
 */
export function layoutWithoutLostLabels(parsed: MermaidGraph, config: LayoutConfig): AsciiGraph {
  const started = budgetNow()
  const graph = layoutKeepingLabels(parsed, config)
  if (!graph.refusedGrowth || budgetLeftMs() < budgetNow() - started) return graph
  // The edges the label repair kept out of the second search stay out
  const grown = unlessLimitHit(() => {
    const layout = layoutAndDraw(parsed, { ...config, noCrossingRetry: graph.config.noCrossingRetry, retryGrowth: true })
    return keepsGrowth(graph, layout) ? layout : undefined
  })
  return grown ?? graph
}

/** Whether the layout with growth loses no label more and saves crossings worth the size it gains. */
function keepsGrowth(graph: AsciiGraph, grown: AsciiGraph): boolean {
  return grown.lostLabels.length <= graph.lostLabels.length && growthPaysOff(
    drawnCrossings(graph) - drawnCrossings(grown),
    grown.canvas.length - graph.canvas.length,
    (grown.canvas[0]?.length ?? 0) - (graph.canvas[0]?.length ?? 0),
  )
}

/**
 * Lay the graph out as layoutWithoutLostLabels does. If a branch of a bundle crossed
 * foreign lines (see bundle-crossings.ts), the graph is laid out once more with those
 * edges outside their bundles: an edge of its own gets the second search for fewer
 * crossings. That picture is kept only if it loses no label more and saves crossings
 * that are worth the size it gains (see keepsGrowth), and only if the time left covers
 * what the first layout took.
 */
export function layoutUnbundlingCrossings(parsed: MermaidGraph, config: LayoutConfig): AsciiGraph {
  const started = budgetNow()
  const graph = layoutWithoutLostLabels(parsed, config)
  if (graph.crossedBranches.length === 0 || budgetLeftMs() < budgetNow() - started) return graph
  const unbundled = unlessLimitHit(() => layoutWithoutLostLabels(parsed, { ...config, unbundled: new Set(graph.crossedBranches) }))
  return unbundled && keepsGrowth(graph, unbundled) ? unbundled : graph
}

function renderGraph(parsed: MermaidGraph, config: RenderConfig): Picture {
  noteEdgeCount(parsed.edges.length)
  const layoutInput = parsed.direction === 'BT' ? withReversedLabelLines(parsed) : parsed
  const graph = layoutUnbundlingCrossings(layoutInput, layoutConfigFor(parsed, config))

  if (parsed.direction === 'BT') {
    flipForBottomToTop(graph)
  }
  if (parsed.direction === 'RL') flipForRightToLeft(graph)

  return withoutBlankEdgeRows(canvasToPicture(graph.canvas, graph.roleCanvas))
}

/**
 * Drop the rows of blanks above and below the picture. They come from an empty
 * frame that is drawn lower than its rank (see frame-boxes.ts): its rank keeps the rows.
 */
function withoutBlankEdgeRows(picture: Picture): Picture {
  const isBlank = (row: Picture[number]) => row.every(segment => segment.text.trim() === '')
  const first = picture.findIndex(row => !isBlank(row))
  if (first < 0) return picture
  return picture.slice(first, picture.findLastIndex(row => !isBlank(row)) + 1)
}

export const flowchartType = {
  kind: 'flowchart',
  name: 'flowchart/graph',
  header: /^(graph|flowchart)\b/i,
  render: (text, config) => renderGraph(parseFlowchart(nonEmptyLines(text), config.onWarning), config),
} as const satisfies DiagramType

export const stateType = {
  kind: 'state',
  name: 'stateDiagram',
  header: /^stateDiagram(-v2)?$/i,
  render: (text, config) => renderGraph(parseStateDiagram(nonEmptyLines(text)), config),
} as const satisfies DiagramType
