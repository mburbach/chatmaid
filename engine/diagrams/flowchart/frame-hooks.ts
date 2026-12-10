// ============================================================================
// ASCII renderer — an edge from a composite state to a state inside it
//
// Such an edge starts on the frame line of the composite state and runs into
// it, so the frame is drawn around its own start:
//
//   ┌─ X ─┬─────────┐
//   │     │         │
//   │     ▼         │
//   │   ╭───╮       │
//   │   │ c │       │
//
// The parser gives the edge a hook as its source (see parse-state-hooks.ts):
// a node inside the frame that draws nothing and is laid out and routed like
// any other, so the line finds its place between the others. Once the route
// is known, `reachFrameLines` prolongs it from the start at the hook to the
// frame line, across the flow.
// ============================================================================

import type { AsciiGraph, AsciiNode, GridCoord } from './graph-types.js'
import { getNodeSubgraph } from './grid-subgraphs.js'
import { mergePath } from './pathfinder.js'
import { getEffectiveDirection } from './grid-subgraphs.js'

/** Whether the node is the hook of an edge that starts on the frame line of its composite state. */
export function isHook(node: AsciiNode): boolean {
  return node.shape === 'frame-hook'
}

/** Prolong the route of every edge that starts at a hook to the frame line of the hook's frame. */
export function reachFrameLines(graph: AsciiGraph): void {
  for (const edge of graph.edges) {
    const rect = isHook(edge.from) && edge.path.length > 0 ? graph.frames.rectOf(getNodeSubgraph(graph, edge.from)!) : undefined
    if (!rect) continue
    // The frame may flow another way than the diagram (see getEffectiveDirection)
    const sideways = getEffectiveDirection(graph, edge.from) === 'LR'
    const onFrame = (start: GridCoord): GridCoord => (sideways ? { x: rect.x0, y: start.y } : { x: start.x, y: rect.y0 })
    const prolonged = (path: GridCoord[]) => mergePath([onFrame(path[0]!), ...path])
    edge.path = prolonged(edge.path)
    // The part that is drawn for an edge in a bundle (see draw-bundles.ts)
    if (edge.pathToJunction?.length) edge.pathToJunction = prolonged(edge.pathToJunction)
  }
}
