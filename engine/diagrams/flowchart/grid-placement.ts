// ============================================================================
// ASCII renderer — node placement on the grid
//
// Ported from AlexanderGrooff/mermaid-ascii cmd/graph.go + cmd/mapping_node.go.
// Puts every node on the logical grid. Swimlanes have their own placement.
// A graph whose subgraphs keep one direction is placed by ranks like dagre
// (grid-layers.ts). A subgraph with its own direction needs the placement
// parent by parent (grid-parent-placement.ts): its nodes stand beside their
// parent instead of on a rank.
// ============================================================================

import type { AsciiGraph, AsciiNode } from './graph-types.js'
import { getNodeSubgraph, isNodeInAnySubgraph } from './grid-subgraphs.js'
import { hasLanes, placeNodesInLanes } from './grid-lanes.js'
import { findBackEdges } from './grid-levels.js'
import { flowPairs } from './flow-pairs.js'
import { placeByRanks, type RankedPlacement } from './grid-layers.js'
import { placeParentByParent, type RootGroups } from './grid-parent-placement.js'
import { evictForeignNodes } from './frame-eviction.js'

/** Without ranks there are no slots and no long edges. */
const NO_RANKS: RankedPlacement = { slots: [], longEdges: new Set() }

/** Place all nodes. Only the placement by ranks has slots and long edges. */
export function placeNodes(graph: AsciiGraph): RankedPlacement {
  if (hasLanes(graph)) {
    placeNodesInLanes(graph)
    evictForeignNodes(graph)
    return NO_RANKS
  }
  const roots = splitRootNodes(graph, findRootNodes(graph))
  const backEdges = findBackEdges(graph, [...roots.external, ...roots.inSubgraph])
  if (graph.subgraphs.some(sg => sg.direction)) {
    placeParentByParent(graph, roots, backEdges)
    evictForeignNodes(graph)
    return NO_RANKS
  }
  // Separated subgraph roots (LR) stand one rank in, as in the placement parent by parent
  const minRanks = new Map(roots.inSubgraph.map(node => [node, 1]))
  return placeByRanks(graph, backEdges, minRanks)
}

/** Identify root nodes — nodes that aren't the target of any edge. */
function findRootNodes(graph: AsciiGraph): AsciiNode[] {
  const pairs = flowPairs(graph)
  const nodesFound = new Set<string>()
  const initialRoots: AsciiNode[] = []

  for (const node of graph.nodes) {
    if (!nodesFound.has(node.name)) {
      initialRoots.push(node)
    }
    nodesFound.add(node.name)
    for (const pair of pairs) {
      if (pair.from === node) nodesFound.add(pair.to.name)
    }
  }

  // Filter out subgraph nodes that have incoming edges from external sources.
  // This handles the case where subgraph is declared before external nodes
  // (e.g., `subgraph s; A-->B; end; X-->A` - A shouldn't be a root, X should).
  return initialRoots.filter(node => {
    const nodeSg = getNodeSubgraph(graph, node)
    if (!nodeSg) return true  // external nodes: keep as roots

    // Has an incoming edge from outside its subgraph → not a root
    return !pairs.some(pair => pair.to === node && getNodeSubgraph(graph, pair.from) !== nodeSg)
  })
}

/**
 * In LR mode with both external and subgraph roots, separate them
 * so subgraph roots are placed one level deeper.
 * Otherwise all roots are external roots.
 */
function splitRootNodes(graph: AsciiGraph, rootNodes: AsciiNode[]): RootGroups {
  const pairs = flowPairs(graph)
  let hasExternalRoots = false
  let hasSubgraphRootsWithEdges = false
  for (const node of rootNodes) {
    if (isNodeInAnySubgraph(graph, node)) {
      if (pairs.some(pair => pair.from === node)) hasSubgraphRootsWithEdges = true
    } else {
      hasExternalRoots = true
    }
  }

  const shouldSeparate = graph.config.graphDirection === 'LR' && hasExternalRoots && hasSubgraphRootsWithEdges
  if (!shouldSeparate) return { external: rootNodes, inSubgraph: [] }

  return {
    external: rootNodes.filter(n => !isNodeInAnySubgraph(graph, n)),
    inSubgraph: rootNodes.filter(n => isNodeInAnySubgraph(graph, n)),
  }
}
