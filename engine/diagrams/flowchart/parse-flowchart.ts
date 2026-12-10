// Message text for an invalid direction adapted from zombie-mermaid (github.com/dfadler/zombie-mermaid, commit dc99060),
// MIT License, Copyright (c) 2026 Craft Docs, Copyright (c) 2026 Dustin Fadler.

import type { MermaidGraph, MermaidSubgraph, Direction } from './types.js'
import { checkBudget, checkNestingDepth } from '../../core/budget.js'
import { markdownStringLabel } from '../../core/markdown-label.js'
import { resolveSubgraphEndpoints } from './parse-frame-ends.js'
import { parseEdgeLine } from './parse-edge-line.js'
import { splitFlowchartStatements } from './split-statements.js'
import {
  createEmptyGraph, parseStyleProps, handleLinkStyle, closeInnermostScope,
  DIRECTION_LINE_REGEX, NODE_ID, NODE_ID_LIST, ID_PART, idRegex, type GraphScope,
} from './parse-shared.js'
import { runHandlers, type LineHandler } from '../../core/line-handlers.js'

// ============================================================================
// Flowchart parser
//
// Supports: graph TD / flowchart LR, subgraphs, classDef / class / style /
// linkStyle statements and edge chains (see parse-edge-line.ts).
// ============================================================================

// Statement regexes built from the shared node-ID rule
const CLASS_DEF_REGEX = idRegex(String.raw`^classDef\s+(${NODE_ID})\s+(.+)$`)
const CLASS_ASSIGNMENT_REGEX = idRegex(String.raw`^class\s+(${NODE_ID_LIST})\s+(${NODE_ID})$`)
const STYLE_REGEX = idRegex(String.raw`^style\s+(${NODE_ID_LIST})\s+(.+)$`)
const SUBGRAPH_BRACKET_REGEX = idRegex(String.raw`^(${NODE_ID})\s*\[(.+)\]$`)

// `click`, a space and a node ID start a click statement, whatever follows
// (link, callback, tooltip, target). A node named click with an edge
// ("click --> B", "click[Text] --> B") has no node ID after the space.
const CLICK_REGEX = idRegex(String.raw`^click\s+${NODE_ID}(?:\s.*)?$`)

/** Parse a flowchart; `lines[0]` is the header. A ";" ends a statement like a line break. */
export function parseFlowchart(lines: string[], onWarning?: (message: string) => void): MermaidGraph {
  const statements = lines.flatMap(splitFlowchartStatements)
  const headerMatch = statements[0]?.match(/^(?:graph|flowchart)\s+(TD|TB|LR|BT|RL)\s*$/i)
  if (!headerMatch) {
    const direction = lines[0]?.match(/^(?:graph|flowchart)\b\s*(.*)$/i)?.[1]?.trim()
    if (direction) {
      throw new Error(`Invalid direction "${direction}" in header "${lines[0]}". Expected one of: TD, TB, LR, BT, RL.`)
    }
    throw new Error(`Invalid mermaid header: "${lines[0]}". Expected "graph TD", "flowchart LR", "stateDiagram-v2", etc.`)
  }

  const scope: GraphScope = {
    graph: createEmptyGraph(headerMatch[1]!.toUpperCase() as Direction),
    stack: [],
    onWarning,
  }

  for (let i = 1; i < statements.length; i++) {
    checkBudget()
    const line = statements[i]!
    if (!runHandlers(STATEMENT_HANDLERS, line, scope)) {
      // Edge/node definitions
      parseEdgeLine(line, scope)
    }
  }

  resolveSubgraphEndpoints(scope.graph, 'rectangle', onWarning)
  return scope.graph
}

/** Order matters: the first handler that recognises the line wins. */
const STATEMENT_HANDLERS: LineHandler<GraphScope>[] = [
  handleClassDef,
  handleClassAssignment,
  handleClick,
  handleStyle,
  handleLinkStyle,
  handleSubgraphDirection,
  handleSubgraphStart,
  handleSubgraphEnd,
]

/**
 * `click A callback`, `click A "url" _blank`, `click A href "url"`: a link or
 * callback that a text picture cannot show. The line is skipped without a hint.
 */
function handleClick(line: string): boolean {
  return CLICK_REGEX.test(line)
}

/** `classDef name prop:val,prop:val` */
function handleClassDef(line: string, { graph }: GraphScope): boolean {
  const match = line.match(CLASS_DEF_REGEX)
  if (!match) return false
  graph.classDefs.set(match[1]!, parseStyleProps(match[2]!))
  return true
}

/** `class A,B className` */
function handleClassAssignment(line: string, { graph }: GraphScope): boolean {
  const match = line.match(CLASS_ASSIGNMENT_REGEX)
  if (!match) return false
  const nodeIds = match[1]!.split(',').map(s => s.trim())
  for (const id of nodeIds) {
    graph.classAssignments.set(id, match[2]!)
  }
  return true
}

/** `style A,B fill:#f00,stroke:#333` */
function handleStyle(line: string, { graph }: GraphScope): boolean {
  const match = line.match(STYLE_REGEX)
  if (!match) return false
  const nodeIds = match[1]!.split(',').map(s => s.trim())
  const props = parseStyleProps(match[2]!)
  for (const id of nodeIds) {
    graph.nodeStyles.set(id, { ...graph.nodeStyles.get(id), ...props })
  }
  return true
}

/** Direction override inside a subgraph: `direction LR` (ignored outside one) */
function handleSubgraphDirection(line: string, { stack }: GraphScope): boolean {
  const match = line.match(DIRECTION_LINE_REGEX)
  if (!match || stack.length === 0) return false
  stack[stack.length - 1]!.direction = match[1]!.toUpperCase() as Direction
  return true
}

/** `subgraph Label` or `subgraph id [Label]` */
function handleSubgraphStart(line: string, { stack }: GraphScope): boolean {
  const match = line.match(/^subgraph\s+(.+)$/)
  if (!match) return false

  const rest = match[1]!.trim()
  // Check for "subgraph id [Label]" form
  // The ID follows the shared node-ID rule (dots and hyphens allowed)
  const bracketMatch = rest.match(SUBGRAPH_BRACKET_REGEX)
  let id: string
  let label: string
  if (bracketMatch) {
    id = bracketMatch[1]!
    label = markdownStringLabel(bracketMatch[2]!)
  } else {
    // Use the label text as id (slugified)
    label = markdownStringLabel(rest)
    id = rest.replace(/\s+/g, '_').replace(idRegex(`[^${ID_PART}.-]`, 'g'), '')
  }
  const sg: MermaidSubgraph = { id, label, nodeIds: [], children: [] }
  stack.push(sg)
  checkNestingDepth(stack.length)
  return true
}

function handleSubgraphEnd(line: string, scope: GraphScope): boolean {
  if (line !== 'end') return false
  closeInnermostScope(scope)
  return true
}
