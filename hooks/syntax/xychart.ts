// Message texts adapted from zombie-mermaid (github.com/dfadler/zombie-mermaid, commit dc99060), MIT License, Copyright (c) 2026 Craft Docs, Copyright (c) 2026 Dustin Fadler.
//
// Checks for XY charts.

import { hintAt } from './common.js'
import { TITLE_FORM, axisForms } from '../../engine/diagrams/xychart/parser.js'
import type { SourceLine, SyntaxCheck, SyntaxHint } from './hint.js'

const KEYWORD = /^(title|x-axis|y-axis|bar|line)\b/i

/** Hints for a `bar [...]` or `line [...]` line: values missing or not numbers. */
function seriesHints(src: SourceLine): SyntaxHint[] {
  const line = src.text.trim()
  const series = line.match(/^(bar|line)\b[^[]*\[(.*)\]\s*$/i)
  if (series === null) {
    if (!/^(bar|line)\b/i.test(line)) return []
    return [hintAt(src, 'Values missing, expected e.g. bar [1, 2, 3].')]
  }
  const values = series[2]!.split(',').map(v => v.trim())
  const bad = values.findIndex(v => v === '' || !Number.isFinite(Number(v)))
  if (bad < 0) return []
  const message =
    `Invalid numeric value "${values[bad]}" at position ${bad + 1}. ` +
    `Every value in a ${series[1]!.toLowerCase()} [...] list must be a number.`
  return [hintAt(src, message)]
}

/** The forms of a directive that the engine draws (the patterns of its parser), with the expected-syntax hint. */
const DIRECTIVE_FORMS: Record<string, { forms: RegExp[]; help: string }> = {
  title: {
    forms: [TITLE_FORM],
    help: 'title "Chart Title" (the quotes are optional)',
  },
  'x-axis': axisDirective('x', 'x-axis [A, B, C] (categories), x-axis 0 --> 100 (numeric range) or x-axis Title (title only)'),
  'y-axis': axisDirective('y', 'y-axis 0 --> 100 (numeric range) or y-axis Title (title only)'),
}

/** All forms of an axis line; a title, quoted or bare, may precede the categories or the range. */
function axisDirective(axis: 'x' | 'y', help: string): { forms: RegExp[]; help: string } {
  const { categories, range, titleOnly } = axisForms(axis)
  // The engine knows categories only on the x-axis.
  const forms = axis === 'x' ? [categories, range, titleOnly] : [range, titleOnly]
  return { forms, help: `${help}, the title before categories or range is optional` }
}

/** Hint for a title or axis line that matches none of the forms the engine draws. */
function directiveHints(src: SourceLine): SyntaxHint[] {
  const line = src.text.trim()
  const written = line.match(/^(title|x-axis|y-axis)\b/i)?.[1]
  if (written === undefined) return []
  const keyword = written.toLowerCase()
  if (written !== keyword) return [hintAt(src, `Keywords are lowercase: the engine skips "${written}", write "${keyword}".`)]
  const { forms, help } = DIRECTIVE_FORMS[keyword]!
  if (forms.some(form => form.test(line))) return []
  return [hintAt(src, `Malformed xychart-beta "${keyword}" directive. Expected: ${help}.`)]
}

export const checkXyChart: SyntaxCheck = lines => {
  const hints: SyntaxHint[] = []
  for (const src of lines) {
    if (!KEYWORD.test(src.text.trim())) hints.push(hintAt(src, 'Line not understood.'))
    hints.push(...seriesHints(src), ...directiveHints(src))
  }
  return hints
}
