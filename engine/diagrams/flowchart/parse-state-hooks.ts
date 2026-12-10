import type { MermaidGraph } from './types.js'
import { flatten } from './parse-frame-ends.js'

// ============================================================================
// Edges from a composite state to a state inside it
//
//   state X { [*] --> c }
//   X --> c
//
// The edge starts on the frame line of X and runs into the frame. It cannot
// start at X itself, which the layout only knows as a block around its
// members, so it starts at a hook: a node inside X that draws nothing (see
// frame-hooks.ts). Only a direct member of X is reached this way; an edge to a
// state of a nested frame, from a state to its own frame and from a frame to
// itself stay as they are and are left out when drawn.
// ============================================================================

/** Replace the source of every edge from a composite state to one of its own states by a hook inside that state, first in its frame. */
export function anchorFrameEdges(graph: MermaidGraph): void {
  for (const frame of flatten(graph.subgraphs)) {
    graph.edges.forEach((edge, index) => {
      if (edge.source !== frame.id || !frame.nodeIds.includes(edge.target)) return
      const id = `[hook ${frame.id} ${index}]`
      graph.nodes.set(id, { id, label: '', shape: 'frame-hook' })
      frame.nodeIds.unshift(id)
      edge.source = id
    })
  }
}
