// Checks for gitGraphs: the parser's complaints about branches and commits.

import { parseGitGraph } from '../../engine/diagrams/gitgraph/parser.js'
import { readGitGraphConfig } from '../../engine/diagrams/gitgraph/config.js'
import { hintAt } from './common.js'
import type { SyntaxCheck, SyntaxHint } from './hint.js'

export const checkGitGraph: SyntaxCheck = (lines, _header, config) => {
  const hints: SyntaxHint[] = []
  // The parser counts its header as line 0, so line i of the parser is lines[i - 1].
  parseGitGraph(['gitGraph', ...lines.map(src => src.text.trim())], (message, index) => {
    hints.push(hintAt(lines[index - 1]!, message))
  }, readGitGraphConfig(config))
  return hints
}
