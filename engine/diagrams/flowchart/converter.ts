// ============================================================================
// ASCII renderer — MermaidGraph → AsciiGraph converter
//
// Bridges the existing TypeScript parser output to the ASCII renderer's
// internal graph structure. This avoids maintaining a separate parser
// for ASCII rendering — we reuse parseFlowchart() or parseStateDiagram() and convert its output.
// ============================================================================

import type { MermaidGraph, MermaidSubgraph } from './types.js'
import type { AsciiGraph, AsciiNode, AsciiEdge, AsciiSubgraph, LayoutConfig } from './graph-types.js'
import { EMPTY_STYLE } from './graph-types.js'
import { FineLines } from './fine-lines.js'
import { blockGeometry, fineLinesForDocks } from './grid-block.js'
import { mostDocksOnSide } from './dock-demand.js'
import { hasSelfEdge, mostSelfEdges } from './self-loops.js'
import { FrameGrid } from './frame-grid.js'
import { checkBudget } from '../../core/budget.js'
import { OccupiedGrid } from './occupied-grid.js'
import { endsKey } from './edge-ends.js'
import { frameProxy } from './frame-proxies.js'
import { warnFrameEdgeSkipped } from './warnings.js'
import { mkCanvas, mkRoleCanvas } from '../../core/canvas.js'
import { DockLedger } from './dock-ledger.js'
import { convertNotes } from './note-convert.js'
import { isBarState } from './compact-state.js'
import { choiceSymbol } from './shapes/state.js'
import { getEffectiveDirection } from './grid-subgraphs.js'

/**
 * Convert a parsed MermaidGraph into an AsciiGraph ready for grid layout.
 *
 * Key mappings:
 * - MermaidGraph.nodes (Map) → ordered AsciiNode[] preserving insertion order
 * - MermaidGraph.edges → AsciiEdge[] with resolved node references; an end that
 *   names a subgraph becomes a frame end with a proxy node (see frame-proxies.ts)
 * - MermaidGraph.subgraphs → AsciiSubgraph[] with parent/child tree
 * - Node labels are used as display names (not raw IDs)
 */
export function convertToAsciiGraph(parsed: MermaidGraph, config: LayoutConfig): AsciiGraph {
  const nodeMap = convertNodes(parsed)
  const nodes = [...nodeMap.values()]

  // Convert subgraphs recursively
  const subgraphs: AsciiSubgraph[] = []
  for (const mSg of parsed.subgraphs) {
    convertSubgraph(mSg, null, nodeMap, subgraphs)
  }

  // Deduplicate subgraph node membership to match Go parser behavior.
  // In Go, a node belongs only to the subgraph where it was FIRST DEFINED.
  // The TS parser adds referenced nodes to all subgraphs they appear in,
  // which causes incorrect bounding boxes when nodes span subgraph boundaries.
  deduplicateSubgraphNodes(parsed.subgraphs, subgraphs, nodeMap)

  const edges = convertEdges(parsed, nodeMap, subgraphs, config)

  applyClassDefinitions(parsed, nodeMap)

  const graph: AsciiGraph = {
    nodes,
    edges,
    canvas: mkCanvas(0, 0),
    roleCanvas: mkRoleCanvas(0, 0),
    grid: new OccupiedGrid(),
    columnWidth: new Map(),
    fineLines: new FineLines(),
    docks: new DockLedger(),
    block: blockGeometry(),
    rowHeight: new Map(),
    subgraphs,
    notes: convertNotes(parsed, nodeMap, subgraphs, config),
    noteStacks: [],
    boxTrims: new Map(),
    frames: FrameGrid.EMPTY,
    config,
    bundles: [], // Populated by analyzeEdgeBundles() during layout
    lostLabels: [],
    refusedGrowth: false,
    crossedBranches: [],
  }
  boxBarsAcrossTheFlow(graph)
  boxPseudoStatesWithLoops(graph)
  graph.edges = mergeTwinsAtBars(graph.edges)
  // The blocks hold the docks of the busiest side as well as the self edges (see dock-demand.ts)
  graph.block = blockGeometry(Math.max(mostSelfEdges(graph.edges), fineLinesForDocks(mostDocksOnSide(graph))))
  return graph
}

/**
 * A fork or join in a subgraph that runs the other way than the graph stays a
 * box with its name: its bar would lie across the edges of the graph, not
 * across the lines of the subgraph (see fork-bars.ts).
 */
function boxBarsAcrossTheFlow(graph: AsciiGraph): void {
  for (const node of graph.nodes) {
    if (isBarState(node) && getEffectiveDirection(graph, node) !== graph.config.graphDirection) node.shape = 'rounded'
  }
}

/**
 * A choice, fork or join with a self edge is a plain box: the small box of a
 * choice has one dock per side and a loop needs two (see self-loops.ts), so it
 * would share a dock with the line that leaves the choice; a bar has no side
 * for the two ends of a loop. A choice keeps its ◇ in the box, a fork and a
 * join their name.
 */
function boxPseudoStatesWithLoops(graph: AsciiGraph): void {
  for (const node of graph.nodes.filter(n => hasSelfEdge(graph, n))) {
    if (node.shape === 'state-choice') node.displayLabel = choiceSymbol(graph.config.useAscii)
    if (node.shape === 'state-choice' || isBarState(node)) node.shape = 'rounded'
  }
}

/** Whether the edge starts or ends at a fork or join bar. */
function touchesBar(edge: AsciiEdge): boolean {
  return isBarState(edge.from) || isBarState(edge.to)
}

/**
 * A bar takes any number of lines, each in its own column, but only one line
 * between the same two ends: a second edge between them (`f --> A` and
 * `f --> A : again`) is merged into the first, which then shows both labels.
 */
function mergeTwinsAtBars(edges: AsciiEdge[]): AsciiEdge[] {
  const kept: AsciiEdge[] = []
  const keptAtBars = new Map<string, AsciiEdge>()
  for (const edge of edges) {
    const key = touchesBar(edge) ? endsKey(edge) : undefined
    const twin = key === undefined ? undefined : keptAtBars.get(key)
    if (twin) twin.text = [...new Set([twin.text, edge.text].filter(text => text.length > 0))].join(' / ')
    else {
      kept.push(edge)
      if (key !== undefined) keptAtBars.set(key, edge)
    }
  }
  return kept
}

/** Build the node map preserving the insertion order of the parsed nodes. */
function convertNodes(parsed: MermaidGraph): Map<string, AsciiNode> {
  const nodeMap = new Map<string, AsciiNode>()
  let index = 0

  for (const [id, mNode] of parsed.nodes) {
    const asciiNode: AsciiNode = {
      // Use the parser ID as the unique identity key to avoid collisions
      // when multiple nodes share the same label (e.g. A[Web Server], C[Web Server]).
      name: id,
      // The label is used for rendering inside the box.
      displayLabel: mNode.label,
      // Preserve shape from parser for shape-aware rendering
      shape: mNode.shape,
      index,
      gridCoord: null,
      drawingCoord: null,
      drawing: null,
      drawn: false,
      styleClassName: '',
      styleClass: EMPTY_STYLE,
    }
    nodeMap.set(id, asciiNode)
    index++
  }
  return nodeMap
}

/** One end of an edge: a node, or a frame with the node that stands for it. */
interface ResolvedEnd {
  node: AsciiNode
  frame?: AsciiSubgraph
}

/** The node or frame the ID names, or undefined if it names neither (or a frame without any node). */
function resolveEnd(
  id: string, leaving: boolean, nodeMap: Map<string, AsciiNode>, subgraphs: AsciiSubgraph[],
): ResolvedEnd | undefined {
  const node = nodeMap.get(id)
  if (node) return { node }
  const frame = subgraphs.find(sg => sg.id === id)
  const proxy = frame && frameProxy(frame, leaving)
  return frame && proxy ? { node: proxy, frame } : undefined
}

/** Whether `frame` is `other` or lies around it or inside it. */
function framesNested(frame: AsciiSubgraph, other: AsciiSubgraph): boolean {
  const around = (inner: AsciiSubgraph, outer: AsciiSubgraph) => {
    for (let sg: AsciiSubgraph | null = inner; sg; sg = sg.parent) if (sg === outer) return true
    return false
  }
  return around(frame, other) || around(other, frame)
}

/** Whether an edge from `a` to `b` would join a frame with its own content (or the frame with itself). */
function joinsFrameWithContent(a: ResolvedEnd, b: ResolvedEnd): boolean {
  const within = (end: ResolvedEnd, frame: AsciiSubgraph) => end.frame ? framesNested(end.frame, frame) : frame.nodes.includes(end.node)
  return (a.frame !== undefined && within(b, a.frame)) || (b.frame !== undefined && within(a, b.frame))
}

/**
 * Build edges with resolved ends. An edge between a frame and its own content
 * cannot be drawn; the caller is told and the edge is left out.
 */
function convertEdges(
  parsed: MermaidGraph, nodeMap: Map<string, AsciiNode>, subgraphs: AsciiSubgraph[], config: LayoutConfig,
): AsciiEdge[] {
  const edges: AsciiEdge[] = []
  // How many edges so far run between the same two ends: a lookup, not a search through all edges
  const seen = new Map<string, number>()
  for (const mEdge of parsed.edges) {
    checkBudget()
    const from = resolveEnd(mEdge.source, true, nodeMap, subgraphs)
    const to = resolveEnd(mEdge.target, false, nodeMap, subgraphs)
    if (!from || !to) continue
    if (joinsFrameWithContent(from, to)) {
      warnFrameEdgeSkipped(config, mEdge.source, mEdge.target)
      continue
    }

    const edge: AsciiEdge = {
      from: from.node,
      to: to.node,
      fromFrame: from.frame,
      toFrame: to.frame,
      text: mEdge.label ?? '',
      path: [],
      labelLine: [],
      startDir: { x: 0, y: 0 },
      endDir: { x: 0, y: 0 },
      style: mEdge.style,
      startEnd: mEdge.startEnd,
      endEnd: mEdge.endEnd,
    }
    const key = endsKey(edge)
    edge.parallel = seen.get(key) ?? 0
    seen.set(key, edge.parallel + 1)
    edges.push(edge)
  }
  return edges
}

/** Apply class definitions to the nodes they are assigned to. */
function applyClassDefinitions(parsed: MermaidGraph, nodeMap: Map<string, AsciiNode>): void {
  for (const [nodeId, className] of parsed.classAssignments) {
    const node = nodeMap.get(nodeId)
    const classDef = parsed.classDefs.get(className)
    if (node && classDef) {
      node.styleClassName = className
      node.styleClass = { name: className, styles: classDef }
    }
  }
}

/** Normalize subgraph direction: BT→TD, RL→LR (same as root graph normalization). */
function normalizeSubgraphDirection(direction: MermaidSubgraph['direction']): 'LR' | 'TD' | undefined {
  if (!direction) return undefined
  return (direction === 'LR' || direction === 'RL') ? 'LR' : 'TD'
}

/**
 * Recursively convert a MermaidSubgraph to AsciiSubgraph.
 * Flattens the tree into the subgraphs array while maintaining parent/child references.
 * This matches the Go implementation where all subgraphs are in a flat list
 * but linked via parent/children pointers.
 */
function convertSubgraph(
  mSg: MermaidSubgraph,
  parent: AsciiSubgraph | null,
  nodeMap: Map<string, AsciiNode>,
  allSubgraphs: AsciiSubgraph[],
): AsciiSubgraph {
  const sg: AsciiSubgraph = {
    id: mSg.id,
    name: mSg.label,
    nodes: [],
    parent,
    children: [],
    minX: 0, minY: 0, maxX: 0, maxY: 0,
    direction: normalizeSubgraphDirection(mSg.direction),
  }

  // Resolve node references
  for (const nodeId of mSg.nodeIds) {
    const node = nodeMap.get(nodeId)
    if (node) sg.nodes.push(node)
  }

  allSubgraphs.push(sg)

  // Recurse into children
  for (const childMSg of mSg.children) {
    const child = convertSubgraph(childMSg, sg, nodeMap, allSubgraphs)
    sg.children.push(child)

    // Child nodes are also part of parent subgraphs (Go behavior).
    // The Go parser adds nodes to ALL subgraphs in the stack, so a nested
    // node belongs to both the inner and outer subgraph.
    for (const childNode of child.nodes) {
      if (!sg.nodes.includes(childNode)) {
        sg.nodes.push(childNode)
      }
    }
  }

  return sg
}

/**
 * Deduplicate subgraph node membership to match Go parser behavior.
 *
 * The Go parser only adds a node to the subgraph that was active when the node
 * was FIRST CREATED. If a node is later referenced inside a different subgraph,
 * it is NOT added to that subgraph. The TS parser is more permissive — it adds
 * referenced nodes to whichever subgraph they appear in.
 *
 * This function fixes the discrepancy by:
 * 1. Walking the edges to determine which nodes were first created inside each subgraph
 * 2. Removing nodes from subgraphs where they weren't first created
 */
function deduplicateSubgraphNodes(
  mermaidSubgraphs: MermaidSubgraph[],
  asciiSubgraphs: AsciiSubgraph[],
  nodeMap: Map<string, AsciiNode>,
): void {
  // Build a map from MermaidSubgraph to its corresponding AsciiSubgraph.
  // The ordering matches since we convert them in the same order.
  const sgMap = new Map<MermaidSubgraph, AsciiSubgraph>()
  buildSgMap(mermaidSubgraphs, asciiSubgraphs, sgMap)

  const nodeOwner = claimSubgraphNodes(mermaidSubgraphs, sgMap)

  // Now remove nodes from subgraphs that don't own them.
  // A node should remain in: its owner subgraph + all ancestors of the owner.
  for (const asciiSg of asciiSubgraphs) {
    asciiSg.nodes = asciiSg.nodes.filter(node => keepsNode(asciiSg, node, nodeMap, nodeOwner))
  }
}

/**
 * Determine which subgraph owns each node: the first one that names it.
 * A node is first defined in the subgraph where it first appears as a NEW node
 * in the ordered edge/node list. We approximate this by checking the global
 * node insertion order against subgraph membership.
 *
 * Walks all mermaid subgraphs in document order. For each subgraph,
 * claims nodes that haven't been claimed yet by any previous subgraph.
 */
function claimSubgraphNodes(
  mermaidSubgraphs: MermaidSubgraph[],
  sgMap: Map<MermaidSubgraph, AsciiSubgraph>,
): Map<string, AsciiSubgraph> {
  const nodeOwner = new Map<string, AsciiSubgraph>() // nodeId → owning subgraph

  function claimNodes(mSg: MermaidSubgraph): void {
    const asciiSg = sgMap.get(mSg)
    if (!asciiSg) return

    // Recurse into children first (they appear before parent in the Go parser stack,
    // but nodes defined in children are added to parent too — this is handled by
    // the convertSubgraph function which propagates child nodes to parents).
    // For dedup, we process children first so their claims propagate up correctly.
    for (const child of mSg.children) {
      claimNodes(child)
    }

    // Claim unclaimed nodes in this subgraph
    for (const nodeId of mSg.nodeIds) {
      if (!nodeOwner.has(nodeId)) {
        nodeOwner.set(nodeId, asciiSg)
      }
    }
  }

  for (const mSg of mermaidSubgraphs) {
    claimNodes(mSg)
  }
  return nodeOwner
}

/**
 * Whether `asciiSg` keeps `node`: only if it is the node's owner or an
 * ancestor of the owner. Nodes without any claim are kept as-is.
 */
function keepsNode(
  asciiSg: AsciiSubgraph,
  node: AsciiNode,
  nodeMap: Map<string, AsciiNode>,
  nodeOwner: Map<string, AsciiSubgraph>,
): boolean {
  // Find this node's ID in the nodeMap
  let nodeId: string | undefined
  for (const [id, n] of nodeMap) {
    if (n === node) { nodeId = id; break }
  }
  if (!nodeId) return false

  const owner = nodeOwner.get(nodeId)
  if (!owner) return true // not in any subgraph claim — keep as-is

  // Keep the node if this subgraph is the owner or an ancestor of the owner
  return isAncestorOrSelf(asciiSg, owner)
}

/** Check if `candidate` is the same as or an ancestor of `target`. */
function isAncestorOrSelf(candidate: AsciiSubgraph, target: AsciiSubgraph): boolean {
  let current: AsciiSubgraph | null = target
  while (current !== null) {
    if (current === candidate) return true
    current = current.parent
  }
  return false
}

/** Build a mapping from MermaidSubgraph → AsciiSubgraph (matching by position). */
function buildSgMap(
  mSgs: MermaidSubgraph[],
  aSgs: AsciiSubgraph[],
  result: Map<MermaidSubgraph, AsciiSubgraph>,
): void {
  // The asciiSubgraphs array is flat (all subgraphs including nested ones),
  // while mermaidSubgraphs is hierarchical. We need to flatten the mermaid tree
  // in the same order the converter processes them (pre-order DFS).
  const flatMermaid: MermaidSubgraph[] = []
  function flatten(sgs: MermaidSubgraph[]): void {
    for (const sg of sgs) {
      flatMermaid.push(sg)
      flatten(sg.children)
    }
  }
  flatten(mSgs)

  for (let i = 0; i < flatMermaid.length && i < aSgs.length; i++) {
    result.set(flatMermaid[i]!, aSgs[i]!)
  }
}
