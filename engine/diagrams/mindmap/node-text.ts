// ============================================================================
// Mindmap node text
//
// Reads what stands on one node line after the indentation:
//
//   text            id[text]      id(text)      id((text))
//   id))text((      id)text(      id{{text}}    "`**text**`"
//
// The id is dropped, the shape is kept and the text is made plain: Markdown
// marks and quotes go away, a line break becomes a blank.
// ============================================================================

import type { MindNode, Shape } from './types.js'
import { backtickedMarkdownLabel, markdownStringLabel, stripMarkdownEmphasis } from '../../core/markdown-label.js'

/** Shapes by their opening mark; longer marks first, so `((` is not read as `(`. */
const SHAPES: ReadonlyArray<{ open: string; close: string; shape: Shape }> = [
  { open: '((', close: '))', shape: 'circle' },
  { open: '))', close: '((', shape: 'bang' },
  { open: '{{', close: '}}', shape: 'hexagon' },
  { open: ')', close: '(', shape: 'cloud' },
  { open: '(', close: ')', shape: 'round' },
  { open: '[', close: ']', shape: 'square' },
]

const CLASS_SUFFIX = /\s*:::\S+$/
const ID_PART = /^([^()[\]{}]*)(.*)$/

/** Quotes, Markdown marks and line breaks removed, white space made single blanks. */
export function plainText(raw: string): string {
  const unquoted = markdownStringLabel(raw.trim())
  return stripMarkdownEmphasis(backtickedMarkdownLabel(unquoted)).replace(/\s+/g, ' ').trim()
}

function shapeOf(rest: string): { shape: Shape; inner: string } | undefined {
  const found = SHAPES.find(s => rest.startsWith(s.open) && rest.endsWith(s.close) && rest.length >= s.open.length + s.close.length)
  if (found === undefined) return undefined
  return { shape: found.shape, inner: rest.slice(found.open.length, rest.length - found.close.length) }
}

/** A node without children from the text of a node line (trimmed, without a `:::class` suffix). */
export function parseNodeText(line: string): MindNode {
  const withoutClass = line.replace(CLASS_SUFFIX, '')
  const [, id = '', rest = ''] = ID_PART.exec(withoutClass) ?? []
  const shaped = rest === '' ? undefined : shapeOf(rest)
  if (shaped === undefined) return { text: plainText(withoutClass), shape: 'plain', children: [] }
  return { text: plainText(shaped.inner), shape: shaped.shape, children: [] }
}
