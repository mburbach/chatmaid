// ============================================================================
// Mindmap parser
//
// Parses Mermaid mindmap syntax into a typed Mindmap.
//
//   mindmap
//     Root
//       Branch
//         Leaf
//       id[Other branch]
//         ::icon(fa fa-book)
//
// The tree comes from the indentation: the parent of a node is the nearest
// node above it with a smaller indentation. Icon and class lines are read and
// ignored. A second root is reported and left out; the lines below it hang under the
// nearest earlier node with less indentation. The root may also stand on the
// header line (`mindmap root`).
// The lines must keep their indentation (see `contentLines`).
// ============================================================================

import type { MindNode, Mindmap } from './types.js'
import { parseNodeText } from './node-text.js'
import { clip } from '../../core/clip.js'

/** Called with the message and the index of the offending line in the parsed lines. */
export type Warn = ((message: string, lineIndex: number) => void) | undefined

interface Open {
  indent: number
  node: MindNode
}

interface ParseState {
  root: MindNode | undefined
  /** The nodes from the root down to the last one read; the last has the deepest indentation. */
  open: Open[]
  warn: Warn
}

/** The lines of the text without blank lines and `%%` comments, indentation kept. */
export function contentLines(text: string): string[] {
  return text.split('\n').filter(line => line.trim() !== '' && !line.trim().startsWith('%%'))
}

const isDecoration = (text: string) => text.startsWith('::icon(') || text.startsWith(':::')

const indentOf = (line: string) => line.length - line.trimStart().length

/** Hang the node under its parent. False if it would be a second root; the state is then unchanged. */
function attach(state: ParseState, indent: number, node: MindNode): boolean {
  const depth = state.open.findLastIndex(open => open.indent < indent)
  const parent = state.open[depth]
  if (parent === undefined && state.root !== undefined) return false
  if (parent === undefined) state.root = node
  else parent.node.children.push(node)
  state.open.length = depth + 1
  state.open.push({ indent, node })
  return true
}

function readLine(state: ParseState, line: string, lineIndex: number): void {
  const text = line.trim()
  const indent = indentOf(line)
  if (isDecoration(text)) return
  if (!attach(state, indent, parseNodeText(text))) {
    state.warn?.(`There can be only one root, "${clip(text)}" is left out`, lineIndex)
  }
}

/** The root written after `mindmap` on the header line stands left of every body line. */
function readHeaderRoot(state: ParseState, header: string): void {
  const text = header.trim().replace(/^mindmap\b/i, '').trim()
  if (text !== '') attach(state, -1, parseNodeText(text))
}

/** Parse a Mermaid mindmap from its lines, the header line first. */
export function parseMindmap(lines: string[], warn?: Warn): Mindmap {
  const [header = '', ...body] = lines
  const state: ParseState = { root: undefined, open: [], warn }
  readHeaderRoot(state, header)
  body.forEach((line, i) => readLine(state, line, i + 1))
  return { root: state.root }
}
