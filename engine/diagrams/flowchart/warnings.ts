// ============================================================================
// ASCII renderer — warnings about edges that could not be drawn properly
//
// The graph carries the callback of the caller (config.onWarning); without
// one the warning is dropped.
// ============================================================================

import type { AsciiEdge, AsciiGraph, LayoutConfig } from './graph-types.js'
import { endName } from './edge-ends.js'
import { clip } from '../../core/clip.js'

/** Tell the caller that no route was found and the edge is drawn as a straight line. */
export function warnUnroutedEdge(graph: AsciiGraph, edge: AsciiEdge): void {
  graph.config.onWarning?.(
    `The edge ${endName(edge, true)} --> ${endName(edge, false)} could not be routed and is drawn as a straight line.`,
  )
}

/** Tell the caller that an edge joins a subgraph with its own content (or with itself) and is left out. */
export function warnFrameEdgeSkipped(config: LayoutConfig, source: string, target: string): void {
  config.onWarning?.(`The edge ${clip(source)} --> ${clip(target)} connects a subgraph with its own content and is not drawn.`)
}

/** Tell the caller that a frame still holds a node of another subgraph. */
export function warnFramesNotSeparated(graph: AsciiGraph): void {
  graph.config.onWarning?.('Some subgraphs could not be drawn apart: a frame holds a node that does not belong to it.')
}
