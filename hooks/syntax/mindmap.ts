// Checks for mindmaps: the parser's complaint about a second root, with the header line as it is (it may hold the root).

import { parseMindmap } from '../../engine/diagrams/mindmap/parser.js'
import { hintAt } from './common.js'
import type { SyntaxCheck, SyntaxHint } from './hint.js'

export const checkMindmap: SyntaxCheck = (lines, header = 'mindmap') => {
  const hints: SyntaxHint[] = []
  // The parser counts its header as line 0, so line i of the parser is lines[i - 1]. The indentation must stay.
  parseMindmap([header, ...lines.map(src => src.text)], (message, index) => {
    hints.push(hintAt(lines[index - 1]!, message))
  })
  return hints
}
