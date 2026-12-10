// ============================================================================
// Parser step — subgraphs as the ends of edges
//
// Flowcharts and state diagrams let an edge name a subgraph (or composite
// state) by its ID. While the text is read, such an ID looks like any node, so
// the parsers register a node for it. This step runs when the text is read
// completely and settles what each of these IDs stands for:
// - a subgraph with content wins: the node of the same ID is dropped, and the
//   edge keeps the ID, which the converter resolves to the frame;
// - an empty subgraph that an edge names becomes a plain node with the
//   subgraph's title, as there is no frame to draw.
// ============================================================================

import type { MermaidGraph, MermaidSubgraph, NodeShape } from './types.js'
import { clip } from '../../core/clip.js'

/** All subgraphs of the tree, parents before their children. */
export function flatten(subgraphs: MermaidSubgraph[]): MermaidSubgraph[] {
  return subgraphs.flatMap(sg => [sg, ...flatten(sg.children)])
}

/** Whether the subgraph holds no node and no other subgraph. */
function isEmpty(sg: MermaidSubgraph): boolean {
  return sg.nodeIds.length === 0 && sg.children.length === 0
}

/** Remove the subgraph from the tree. */
function detach(graph: MermaidGraph, sg: MermaidSubgraph): void {
  const lists = [graph.subgraphs, ...flatten(graph.subgraphs).map(parent => parent.children)]
  for (const list of lists) {
    const index = list.indexOf(sg)
    if (index >= 0) list.splice(index, 1)
  }
}

/** An empty subgraph that an edge names turns into a node with the subgraph's title. */
function turnIntoNode(graph: MermaidGraph, sg: MermaidSubgraph, shape: NodeShape): void {
  const node = graph.nodes.get(sg.id) ?? { id: sg.id, label: sg.id, shape }
  if (node.label === sg.id) node.label = sg.label
  graph.nodes.set(sg.id, node)
  detach(graph, sg)
}

/** Drop the node that has the ID of a subgraph; tell the caller if the node had a label or shape of its own. */
function dropNodeOf(graph: MermaidGraph, sg: MermaidSubgraph, shape: NodeShape, onWarning?: (message: string) => void): void {
  const node = graph.nodes.get(sg.id)
  if (!node) return
  if (onWarning && (node.label !== sg.id || node.shape !== shape)) {
    onWarning(`The node ${clip(sg.id)} has the ID of a subgraph, so the subgraph is used and the node is dropped.`)
  }
  graph.nodes.delete(sg.id)
  for (const other of flatten(graph.subgraphs)) other.nodeIds = other.nodeIds.filter(id => id !== sg.id)
}

/**
 * Settle every subgraph ID the parser also knows as a node. `plainShape` is
 * the shape of a node that was made from a bare ID: such a node has nothing
 * of its own to lose.
 */
export function resolveSubgraphEndpoints(
  graph: MermaidGraph, plainShape: NodeShape, onWarning?: (message: string) => void,
): void {
  const named = new Set(graph.edges.flatMap(edge => [edge.source, edge.target]))
  // Inner subgraphs first: one that turns into a node may leave its parent empty
  for (const sg of flatten(graph.subgraphs).reverse()) {
    if (isEmpty(sg) && named.has(sg.id)) turnIntoNode(graph, sg, plainShape)
    else dropNodeOf(graph, sg, plainShape, onWarning)
  }
}
