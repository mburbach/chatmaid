// Checks for pie charts: the parser's complaints about lines that are no slice, negative and repeated slices.

import { parsePie } from '../../engine/diagrams/pie/parser.js'
import { hintAt } from './common.js'
import type { SyntaxCheck, SyntaxHint } from './hint.js'

export const checkPie: SyntaxCheck = (lines, header = 'pie') => {
  const hints: SyntaxHint[] = []
  // The parser counts its header as line 0, so line i of the parser is lines[i - 1]. The header may hold showData and the title.
  parsePie([header.trim(), ...lines.map(src => src.text.trim())], (message, index) => {
    hints.push(hintAt(lines[index - 1]!, message))
  })
  return hints
}
