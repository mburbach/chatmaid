import { checkEdgeCount } from '../../core/budget.js'
import { clip } from '../../core/clip.js'
import type { MermaidNode, NodeShape, EdgeStyle, EdgeEnd } from './types.js'
import { markdownStringLabel } from '../../core/markdown-label.js'
import { defineNode, registerNode, NODE_ID, idRegex, type GraphScope } from './parse-shared.js'

// ============================================================================
// Flowchart edge line parser
//
// Handles chained edges like: A[Label] --> B(Label) -.-> C{Label}
// Also handles & parallel links: A & B --> C & D
// ============================================================================

/**
 * Arrow regex — matches all arrow operators with optional labels.
 *
 * Supported operators:
 *   -->  ---       solid arrow / solid line (longer: --->, ----)
 *   -.-> -.-       dotted arrow / dotted line (longer: -..->, -..-)
 *   ==>  ===       thick arrow / thick line (longer: ===>, ====)
 *   --x  -.-x  ==x   cross end (o instead of x: circle end)
 *   <--> <-.-> <==>  bidirectional variants (x--x, o--o likewise)
 *
 * A start end is only valid with the same kind of end (< with >, x with x,
 * o with o), like in Mermaid. The end sits right at the line: A---oB is a
 * circle edge to B, A --- oben a plain line to oben.
 *
 * Optional label: -->|label text|, also with spaces before it: --> |label text|
 * A label in quotes may hold a pipe: -->|"a|b"|. A quote with no closing quote
 * after it is plain text. Each character fits only one branch, so a label
 * with many quotes and no closing pipe cannot make the match backtrack for long.
 */
export const ARROW_REGEX = /^([xo<])?(-{2,}[-xo>]|-\.+-[xo>]?|={2,}[=xo>])(?:\s*\|((?:"[^"]*"|"(?![^"]*")|[^|"])*)\|)?/

/**
 * Text-embedded label regex — matches "-- label -->", "-. label .->", "== label ==>" syntax.
 * Tried as fallback when ARROW_REGEX doesn't match.
 *
 * Based on PR #36 by @liuxiaopai-ai (https://github.com/lukilabs/beautiful-mermaid/pull/36)
 */
export const TEXT_ARROW_REGEX = /^([xo<])?(--|-\.|==)\s+(.+?)\s+(-{2,}[-xo>]|={2,}[=xo>]|-?\.+-[xo>]?)/

/**
 * Text inside a node shape. A quoted string may hold any character except
 * `"`, so a closing bracket inside the quotes does not end the node. Mermaid
 * does the same (flow.jison: `"` opens the string state, STR is `[^"]+`).
 * Unquoted text stays lazy, as before.
 */
const NODE_TEXT = String.raw`"[^"]*"|.+?`

/**
 * Text of the slash shapes (trapezoid, parallelogram). Unquoted text may not
 * contain a slash-shape end (`/]` or `\]`), so a slash node does not run on to
 * the end of a later slash node on the same line. A lone `]` stays allowed.
 */
const SLASH_NODE_TEXT = String.raw`"[^"]*"|(?:(?![\\/]\]).)+?`

/**
 * Node shape patterns — ordered from most specific delimiters to least.
 * Multi-char delimiters must be tried before single-char to avoid false matches.
 */
const NODE_PATTERNS: Array<{ regex: RegExp; shape: NodeShape }> = [
  // Triple delimiters (must be first)
  { regex: idRegex(String.raw`^(${NODE_ID})\(\(\((${NODE_TEXT})\)\)\)`), shape: 'doublecircle' },  // A(((text)))

  // Double delimiters with mixed brackets
  { regex: idRegex(String.raw`^(${NODE_ID})\(\[(${NODE_TEXT})\]\)`),     shape: 'stadium' },       // A([text])
  { regex: idRegex(String.raw`^(${NODE_ID})\(\((${NODE_TEXT})\)\)`),     shape: 'circle' },        // A((text))
  { regex: idRegex(String.raw`^(${NODE_ID})\[\[(${NODE_TEXT})\]\]`),     shape: 'subroutine' },    // A[[text]]
  { regex: idRegex(String.raw`^(${NODE_ID})\[\((${NODE_TEXT})\)\]`),     shape: 'cylinder' },      // A[(text)]

  // Trapezoid and parallelogram variants — must come before plain [text]
  { regex: idRegex(String.raw`^(${NODE_ID})\[\/(${SLASH_NODE_TEXT})\\\]`), shape: 'trapezoid' },     // A[/text\]
  { regex: idRegex(String.raw`^(${NODE_ID})\[\\(${SLASH_NODE_TEXT})\/\]`), shape: 'trapezoid-alt' }, // A[\text/]
  { regex: idRegex(String.raw`^(${NODE_ID})\[\/(${SLASH_NODE_TEXT})\/\]`), shape: 'parallelogram' },     // A[/text/]
  { regex: idRegex(String.raw`^(${NODE_ID})\[\\(${SLASH_NODE_TEXT})\\\]`), shape: 'parallelogram-alt' }, // A[\text\]

  // Asymmetric flag shape
  { regex: idRegex(String.raw`^(${NODE_ID})>(${NODE_TEXT})\]`),          shape: 'asymmetric' },    // A>text]

  // Double curly braces (hexagon) — must come before single {text}
  { regex: idRegex(String.raw`^(${NODE_ID})\{\{(${NODE_TEXT})\}\}`),     shape: 'hexagon' },       // A{{text}}

  // Single-char delimiters (last — most common, least specific)
  { regex: idRegex(String.raw`^(${NODE_ID})\[(${NODE_TEXT})\]`),         shape: 'rectangle' },     // A[text]
  { regex: idRegex(String.raw`^(${NODE_ID})\((${NODE_TEXT})\)`),         shape: 'rounded' },       // A(text)
  { regex: idRegex(String.raw`^(${NODE_ID})\{(${NODE_TEXT})\}`),         shape: 'diamond' },       // A{text}
]

/** Regex for a bare node reference (just an ID, no shape brackets) */
const BARE_NODE_REGEX = idRegex(String.raw`^(${NODE_ID})`)

/**
 * Regex for ::: class shorthand suffix — matches :::className immediately
 * after a node. Class names follow the same hyphen rule as node IDs, so
 * "A:::warn-->B" keeps its arrow.
 */
const CLASS_SHORTHAND_REGEX = idRegex(String.raw`^:::(${NODE_ID})`)

/** One arrow operator with its label, already stripped from the remaining text. */
interface ParsedArrow {
  startEnd: EdgeEnd
  style: EdgeStyle
  endEnd: EdgeEnd
  label: string | undefined
  remaining: string
}

interface ConsumedNodeGroup {
  ids: string[]
  remaining: string
}

interface ConsumedNode {
  id: string
  remaining: string
}

/**
 * Parse a line that contains node definitions and edges.
 * Handles chaining: A --> B --> C produces edges A→B and B→C.
 * Handles parallel links: A & B --> C & D produces 4 edges.
 */
export function parseEdgeLine(line: string, scope: GraphScope): void {
  const firstGroup = consumeNodeGroup(line.trim(), scope)
  if (!firstGroup || firstGroup.ids.length === 0) return

  let remaining = firstGroup.remaining.trim()
  let prevGroupIds = firstGroup.ids

  // Parse arrow + node-group pairs until the line is exhausted
  while (remaining.length > 0) {
    const arrow = consumeArrow(remaining)
    if (!arrow) {
      warnUnknownArrow(remaining, scope)
      break
    }

    const nextGroup = consumeNodeGroup(arrow.remaining, scope)
    if (!nextGroup || nextGroup.ids.length === 0) {
      warnUnknownArrow(remaining, scope)
      break
    }

    remaining = nextGroup.remaining.trim()
    emitEdges(scope, prevGroupIds, nextGroup.ids, arrow)
    prevGroupIds = nextGroup.ids
  }
}

/** Tell the caller about an arrow the parser cannot read (mixed ends like <--x too). */
function warnUnknownArrow(rest: string, scope: GraphScope): void {
  // Only text starting like an arrow counts. Open brackets and a plain "->"
  // are reported more exactly by the syntax check.
  if (!/^([-=<]|[xo](--|-\.|==))/.test(rest) || rest.startsWith('->')) return
  scope.onWarning?.(`Arrow not understood, the rest of the line is left out: "${clip(rest)}"`)
}

/** Emit Cartesian product of edges: every source × every target */
function emitEdges(
  { graph }: GraphScope,
  sourceIds: string[],
  targetIds: string[],
  arrow: ParsedArrow
): void {
  checkEdgeCount(graph.edges.length + sourceIds.length * targetIds.length)
  for (const source of sourceIds) {
    for (const target of targetIds) {
      graph.edges.push({
        source,
        target,
        label: arrow.label,
        style: arrow.style,
        startEnd: arrow.startEnd,
        endEnd: arrow.endEnd,
      })
    }
  }
}

/** Consume an arrow operator (plain, then text-embedded form) from the start of `text`. */
function consumeArrow(text: string): ParsedArrow | null {
  const arrowMatch = text.match(ARROW_REGEX)
  if (arrowMatch) {
    const arrowOp = arrowMatch[2]!
    const rawLabel = arrowMatch[3]?.trim()
    const ends = matchedEnds(arrowMatch[1], arrowOp, false)
    if (!ends) return null
    return {
      ...ends,
      style: arrowStyleFromOp(arrowOp),
      label: rawLabel ? markdownStringLabel(rawLabel) : undefined,
      remaining: text.slice(arrowMatch[0].length).trim(),
    }
  }

  // Fallback: text-embedded label syntax (-- Yes -->, -. Maybe .->, == Sure ==>)
  const textMatch = text.match(TEXT_ARROW_REGEX)
  if (!textMatch) return null
  const rawLabel = textMatch[3]!.trim()
  const closeOp = textMatch[4]!
  const ends = matchedEnds(textMatch[1], closeOp, true)
  if (!ends) return null
  return {
    ...ends,
    style: textArrowStyleFromOps(textMatch[2]!, closeOp),
    label: rawLabel ? markdownStringLabel(rawLabel) : undefined,
    remaining: text.slice(textMatch[0].length).trim(),
  }
}

/**
 * Consume one or more nodes separated by `&`.
 * E.g. "A & B & C --> ..." returns ids: ['A', 'B', 'C']
 */
function consumeNodeGroup(text: string, scope: GraphScope): ConsumedNodeGroup | null {
  const first = consumeNode(text, scope)
  if (!first) return null

  const ids = [first.id]
  let remaining = first.remaining.trim()

  // Check for & separators
  while (remaining.startsWith('&')) {
    remaining = remaining.slice(1).trim()
    const next = consumeNode(remaining, scope)
    if (!next) break
    ids.push(next.id)
    remaining = next.remaining.trim()
  }

  return { ids, remaining }
}

/**
 * Try to consume a node definition from the start of `text`.
 * If the node has a shape+label (e.g. A[Text]), it's registered in the graph.
 * If it's a bare reference (e.g. A), we look it up or create a default.
 * Also handles ::: class shorthand suffix.
 */
function consumeNode(text: string, scope: GraphScope): ConsumedNode | null {
  const node = consumeShapedNode(text, scope) ?? consumeBareNode(text, scope)
  if (!node) return null

  // Check for ::: class shorthand suffix immediately after the node
  const classMatch = node.remaining.match(CLASS_SHORTHAND_REGEX)
  if (classMatch) {
    scope.graph.classAssignments.set(node.id, classMatch[1]!)
    node.remaining = node.remaining.slice(classMatch[0].length)
  }
  return node
}

/** A node with shape and label, e.g. `A[Text]`. Registers it. */
function consumeShapedNode(text: string, scope: GraphScope): ConsumedNode | null {
  for (const { regex, shape } of NODE_PATTERNS) {
    const match = text.match(regex)
    if (match) {
      const node: MermaidNode = { id: match[1]!, label: markdownStringLabel(match[2]!), shape }
      defineNode(scope, node)
      return { id: node.id, remaining: text.slice(match[0].length) }
    }
  }
  return null
}

/**
 * A bare node reference. A new node is created; a known one keeps its shape
 * and label. Either way the node is named in the current subgraph, so it
 * belongs there even if it was used outside before, as in Mermaid. If several
 * subgraphs name it, the first one to close owns it (see converter.ts).
 */
function consumeBareNode(text: string, scope: GraphScope): ConsumedNode | null {
  const bareMatch = text.match(BARE_NODE_REGEX)
  if (!bareMatch) return null

  const id = bareMatch[1]!
  registerNode(scope, scope.graph.nodes.get(id) ?? { id, label: id, shape: 'rectangle' })
  return { id, remaining: text.slice(bareMatch[0].length) }
}

/** The kind of end a character stands for: > arrow, x cross, o circle, anything else none. */
function endFromChar(char: string | undefined): EdgeEnd {
  if (char === '>' || char === '<') return 'arrow'
  if (char === 'x') return 'cross'
  if (char === 'o') return 'circle'
  return 'none'
}

/**
 * Both ends of a matched arrow. A start end that does not fit the end (<--x)
 * is ignored in the one-word form, like in Mermaid, and makes the text form
 * (x-- ja --> B) invalid (null).
 */
function matchedEnds(
  startChar: string | undefined, op: string, rejectMixed: boolean,
): Pick<ParsedArrow, 'startEnd' | 'endEnd'> | null {
  const endEnd = endFromChar(op[op.length - 1])
  const startEnd = endFromChar(startChar)
  if (startEnd === endEnd) return { startEnd, endEnd }
  if (startEnd !== 'none' && rejectMixed) return null
  return { startEnd: 'none', endEnd }
}

/** Map arrow operator string to edge style (ignoring direction and length) */
function arrowStyleFromOp(op: string): EdgeStyle {
  if (op.includes('.')) return 'dotted'
  if (op.startsWith('=')) return 'thick'
  return 'solid'
}

/** Map text-embedded arrow open/close operators to edge style */
function textArrowStyleFromOps(openOp: string, closeOp: string): EdgeStyle {
  if (openOp === '-.' || closeOp.includes('.')) return 'dotted'
  if (openOp === '==' || closeOp.startsWith('=')) return 'thick'
  return 'solid'
}
