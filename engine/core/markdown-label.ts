// ============================================================================
// Markdown in labels
//
// Mermaid reads label text as Markdown in some places only: flowchart text
// inside a Markdown string ("`...`"), and always in state, class relation and
// ER relation labels. We draw plain text, so the emphasis marks are removed
// the way marked (CommonMark) reads them. "~~x~~" stays as typed, Mermaid
// has no output for it. Sequence diagrams never read Markdown.
// ============================================================================

import { normalizeBrTags } from './multiline-draw.js'

const MARKDOWN_STRING = /^"`([\s\S]*)`"$/
const BACKTICKED = /^`([\s\S]*)`$/
const CODE_SPAN = /(`[^`]*`)/
const ESCAPED_MARK = /\\([*_\\])/g
const PLACEHOLDER = /[\uE000-\uE0FF]/g
const PLACEHOLDER_BASE = 0xe000
// Not preceded or followed by a letter, digit or "_" (Unicode word border).
const BEFORE_WORD = '(?<![\\p{L}\\p{N}_])'
const AFTER_WORD = '(?![\\p{L}\\p{N}_])'

const EMPHASIS_MARKS: Array<[RegExp, string]> = [
  [/(?<!\*)\*\*(?=\S)(.+?)(?<=\S)\*\*(?!\*)/gu, '$1'],
  [new RegExp(`${BEFORE_WORD}__(?=\\S)(.+?)(?<=\\S)__${AFTER_WORD}`, 'gu'), '$1'],
  [/(?<!\*)\*(?=[^\s*])([^*]*?[^\s*]|[^\s*])\*(?!\*)/gu, '$1'],
  [new RegExp(`${BEFORE_WORD}_(?=\\S)([^_]*?\\S)_${AFTER_WORD}`, 'gu'), '$1'],
]

/** Hides `\*`, `\_` and `\\` behind private-use characters so no mark can pair with them. */
function hideEscapes(text: string): string {
  return text.replace(ESCAPED_MARK, (_, char: string) => String.fromCharCode(PLACEHOLDER_BASE + char.charCodeAt(0)))
}

function showEscapes(text: string): string {
  return text.replace(PLACEHOLDER, char => String.fromCharCode(char.charCodeAt(0) - PLACEHOLDER_BASE))
}

function stripMarks(text: string): string {
  return EMPHASIS_MARKS.reduce((result, [regex, replacement]) => result.replace(regex, replacement), text)
}

/**
 * Removes `**x**`, `__x__`, `*x*` and `_x_` marks. `_` only counts at word
 * borders, `\*` stays a literal "*", text in backticks is left as it is.
 */
export function stripMarkdownEmphasis(text: string): string {
  return text
    .split(CODE_SPAN)
    .map((part, i) => (i % 2 === 1 ? part : showEscapes(stripMarks(hideEscapes(part)))))
    .join('')
}

/** A label that Mermaid always reads as Markdown (state, class relation, ER relation). */
export function markdownLabel(raw: string): string {
  return normalizeBrTags(stripMarkdownEmphasis(raw))
}

/**
 * A label where only a Markdown string ("`...`") is read as Markdown, any
 * other text stays as typed. Surrounding spaces do not matter.
 */
export function markdownStringLabel(raw: string): string {
  const inner = raw.trim().match(MARKDOWN_STRING)?.[1]
  return inner === undefined ? normalizeBrTags(raw) : markdownLabel(inner)
}

/** Like `markdownStringLabel` for text whose quotes a parser has already removed. */
export function backtickedMarkdownLabel(unquoted: string): string {
  const inner = unquoted.match(BACKTICKED)?.[1]
  return inner === undefined ? unquoted : markdownLabel(inner)
}
