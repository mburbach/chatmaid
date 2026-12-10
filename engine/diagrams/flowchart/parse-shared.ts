import type { MermaidGraph, MermaidNode, MermaidSubgraph, Direction } from './types.js'

// ============================================================================
// Parser building blocks shared by the flowchart and state diagram parsers
//
// Both diagram kinds produce the same MermaidGraph, because state diagrams
// are drawn by the flowchart drawer.
// ============================================================================

/**
 * Characters of an ID that may start it: letters (also outside ASCII, like "Größe"),
 * digits and underscore. A combining mark (NFD text such as "o" + U+0308) never starts one.
 */
const ID_START = String.raw`\p{L}\p{N}_`

/** Characters an ID may continue with: start characters plus combining marks. */
export const ID_PART = String.raw`${ID_START}\p{M}`

/**
 * Node ID: dots and single hyphens allowed between the parts. Dots may appear
 * anywhere after the first character, as in Mermaid ("A.B", "v1.2").
 * A hyphen only belongs to the ID when an ID character follows it, so
 * "A-->B" and "A-.->B" read as node A and an arrow, while "my-node" stays one ID.
 */
export const NODE_ID = String.raw`[${ID_START}][${ID_PART}.]*(?:-[${ID_START}][${ID_PART}.]*)*`

/**
 * RegExp for a pattern that embeds node IDs. The `u` flag is always set, because
 * `\p{...}` classes do not match without it.
 */
export function idRegex(source: string, flags = ''): RegExp {
  return new RegExp(source, `${flags}u`)
}

/** Comma-separated node IDs, as in `class A,B warn` and `style A,B ...` */
export const NODE_ID_LIST = String.raw`${NODE_ID}(?:,${NODE_ID})*`

/** The graph being built plus the stack of open subgraphs (or composite states). */
export interface GraphScope {
  graph: MermaidGraph
  stack: MermaidSubgraph[]
  /** Receives notes about source the parser could not understand. */
  onWarning?: (message: string) => void
}

export function createEmptyGraph(direction: Direction): MermaidGraph {
  return {
    direction,
    nodes: new Map(),
    edges: [],
    subgraphs: [],
    classDefs: new Map(),
    classAssignments: new Map(),
    nodeStyles: new Map(),
    linkStyles: new Map(),
    notes: [],
  }
}

/** Parse "fill:#f00,stroke:#333" style property strings into a Record */
export function parseStyleProps(propsStr: string): Record<string, string> {
  // Mermaid ends the statement at ";". We read ";" like a "," between properties,
  // as CSS users expect. That is more lenient than Mermaid.
  const props: Record<string, string> = {}
  for (const pair of propsStr.split(/[,;]/)) {
    const colonIdx = pair.indexOf(':')
    if (colonIdx > 0) {
      const key = pair.slice(0, colonIdx).trim()
      const val = pair.slice(colonIdx + 1).trim()
      if (key && val) {
        props[key] = val
      }
    }
  }
  return props
}

/** Matches `direction LR` and captures the direction. */
export const DIRECTION_LINE_REGEX = /^direction\s+(TD|TB|LR|BT|RL)\s*$/i

/** `linkStyle 0 stroke:#f00` or `linkStyle default stroke:#f00` */
export function handleLinkStyle(line: string, { graph }: GraphScope): boolean {
  const match = line.match(/^linkStyle\s+(default|[\d,\s]+)\s+(.+)$/)
  if (!match) return false

  const target = match[1]!.trim()
  const props = parseStyleProps(match[2]!)
  if (target === 'default') {
    graph.linkStyles.set('default', { ...graph.linkStyles.get('default'), ...props })
  } else {
    const indices = target.split(',').map(s => parseInt(s.trim(), 10))
    for (const idx of indices) {
      if (!isNaN(idx)) {
        graph.linkStyles.set(idx, { ...graph.linkStyles.get(idx), ...props })
      }
    }
  }
  return true
}

/** Close the innermost subgraph / composite state and attach it to its parent. */
export function closeInnermostScope({ graph, stack }: GraphScope): void {
  const completed = stack.pop()
  if (!completed) return
  if (stack.length > 0) {
    stack[stack.length - 1]!.children.push(completed)
  } else {
    graph.subgraphs.push(completed)
  }
}

/** Add node ID to the innermost subgraph if we're inside one */
function trackInSubgraph(stack: MermaidSubgraph[], nodeId: string): void {
  if (stack.length > 0) {
    const current = stack[stack.length - 1]!
    if (!current.nodeIds.includes(nodeId)) {
      current.nodeIds.push(nodeId)
    }
  }
}

/** Register a node in the graph (first definition wins) and track it in the current subgraph */
export function registerNode({ graph, stack }: GraphScope, node: MermaidNode): void {
  if (!graph.nodes.has(node.id)) {
    graph.nodes.set(node.id, node)
  }
  trackInSubgraph(stack, node.id)
}

/** Define a node with its shape and text (a later definition overwrites an earlier one) and track it in the current subgraph */
export function defineNode({ graph, stack }: GraphScope, node: MermaidNode): void {
  graph.nodes.set(node.id, node)
  trackInSubgraph(stack, node.id)
}
