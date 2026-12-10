// A cautious check for common syntax errors. The renderer's parsers skip
// lines they do not understand without a message. The picture then looks
// fine but is incomplete. These checks find the common cases and return
// hints with the line. They block nothing: the picture is drawn anyway, so
// a false alarm only costs one sentence. One file per diagram kind.

import type { DiagramConfig } from '../../engine/core/directives.js'
import type { DiagramKind } from '../source.js'
import { checkBudget } from '../../engine/core/budget.js'
import { quotationHints } from './common.js'
import { checkClass } from './class.js'
import { checkEr } from './er.js'
import { checkFlowchart } from './flowchart.js'
import { checkGitGraph } from './gitgraph.js'
import { checkGantt } from './gantt.js'
import { checkMindmap } from './mindmap.js'
import { checkPie } from './pie.js'
import type { SourceLine, SyntaxCheck, SyntaxHint } from './hint.js'
import { checkSequence } from './sequence.js'
import { checkState, withoutNotes } from './state.js'
import { checkTimeline } from './timeline.js'
import { checkXyChart } from './xychart.js'

export type { SourceLine, SyntaxHint } from './hint.js'

const MAX_HINTS = 5

/** The quotation check on all lines, or only on those `select` keeps (free text is not checked). */
function quotationCheck(select: (lines: SourceLine[]) => SourceLine[] = lines => lines): SyntaxCheck {
  return lines => select(lines).flatMap(quotationHints)
}

const checkQuotation = quotationCheck()

const CHECKS: Record<DiagramKind, SyntaxCheck[]> = {
  flowchart: [checkQuotation, checkFlowchart],
  state: [quotationCheck(withoutNotes), checkState],
  sequence: [checkQuotation, checkSequence],
  class: [checkQuotation, checkClass],
  er: [checkQuotation, checkEr],
  timeline: [checkQuotation, checkTimeline],
  xychart: [checkQuotation, checkXyChart],
  gitgraph: [checkQuotation, checkGitGraph],
  gantt: [checkQuotation, checkGantt],
  mindmap: [checkQuotation, checkMindmap],
  pie: [checkQuotation, checkPie],
}

/** The lines after the header line that carry content, raw, with their line numbers. */
function contentLines(text: string): SourceLine[] {
  return text
    .split('\n')
    .map((raw, index) => ({ line: index + 1, text: raw }))
    .slice(1)
    .filter(({ text: raw }) => raw.trim() !== '' && !raw.trim().startsWith('%%'))
}

function withoutDuplicates(hints: SyntaxHint[]): SyntaxHint[] {
  const seen = new Set<string>()
  return hints.filter(({ line, message }) => {
    const key = `${line}:${message}`
    if (seen.has(key)) return false
    seen.add(key)
    return true
  })
}

/**
 * Returns hints at probable syntax errors, sorted by line, at most five.
 * `text` is normalized Mermaid text (see prepare in source.ts); its first
 * line is the header line.
 */
export function checkSyntax(text: string, kind: DiagramKind, config?: DiagramConfig): SyntaxHint[] {
  const lines = contentLines(text)
  const header = text.split('\n')[0]
  const found = CHECKS[kind].flatMap(check => {
    checkBudget()
    return check(lines, header, config)
  })
  return withoutDuplicates(found.sort((a, b) => a.line - b.line)).slice(0, MAX_HINTS)
}
