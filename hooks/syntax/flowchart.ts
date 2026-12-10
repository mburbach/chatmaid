// Checks for flowcharts and, for the edge part, for state diagrams.

import { count, hintAt, OpenerStack, stripQuoted } from './common.js'
import type { SourceLine, SyntaxCheck, SyntaxHint } from './hint.js'

type EdgeStyle = 'flowchart' | 'state'

/** Hints for brackets and arrows of one line (flowchart and state diagram). */
export function edgeHints(src: SourceLine, style: EdgeStyle): SyntaxHint[] {
  const bare = stripQuoted(src.text.trim())
  const messages: string[] = []
  for (const [open, close] of [['[', ']'], ['(', ')']] as const) {
    if (count(bare, open) > count(bare, close)) messages.push(`Bracket ${open} not closed.`)
  }
  if (/(--+>?|==+>?|-\.+->?)\s*(\|[^|]*\|)?\s*$/.test(bare)) messages.push('Arrow without target.')
  if (/^-/.test(bare)) messages.push('Arrow without start.')
  if (hasSingleArrow(bare, style)) messages.push('There is no arrow ->, probably --> is meant.')
  return messages.map(message => hintAt(src, message))
}

// A single arrow -> is not Mermaid. The parser silently skips the line. Text
// in brackets, edge labels and, in state diagrams, the text after the colon
// do not count.
function hasSingleArrow(bare: string, style: EdgeStyle): boolean {
  let arrowPart = bare.replace(/\|[^|]*\|/g, '').replace(/\[[^\]]*\]|\([^)]*\)|\{[^}]*\}/g, '')
  if (style === 'state') arrowPart = arrowPart.replace(/:.*$/, '')
  // An unknown arrow like A -x-> B gets its own hint from the parser.
  arrowPart = arrowPart.replace(/(^|\s)-[^\s-]+->/g, '$1')
  return /(^|[^-.=<])->/.test(arrowPart)
}

export const checkFlowchart: SyntaxCheck = lines => {
  const hints: SyntaxHint[] = []
  const subgraphs = new OpenerStack()
  for (const src of lines) {
    hints.push(...edgeHints(src, 'flowchart'))
    const line = src.text.trim()
    if (/^subgraph\b/i.test(line)) subgraphs.push(src)
    if (/^end$/i.test(line) && !subgraphs.close()) hints.push(hintAt(src, 'There is one end too many.'))
  }
  for (const opener of subgraphs.unclosed()) hints.push(hintAt(opener, 'A subgraph has no end.'))
  return hints
}

