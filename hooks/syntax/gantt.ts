// Checks for gantts: the parser's complaints about dates and ids of the tasks.

import { parseGantt } from '../../engine/diagrams/gantt/parser.js'
import { checkBudget } from '../../engine/core/budget.js'
import { hintAt } from './common.js'
import type { SyntaxCheck, SyntaxHint } from './hint.js'

export const checkGantt: SyntaxCheck = lines => {
  const hints: SyntaxHint[] = []
  // The parser counts its header as line 0, so line i of the parser is lines[i - 1].
  parseGantt(['gantt', ...lines.map(src => {
    checkBudget()
    return src.text.trim()
  })], (message, index) => {
    hints.push(hintAt(lines[index - 1]!, message))
  })
  return hints
}
