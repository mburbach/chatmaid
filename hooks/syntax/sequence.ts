// Message texts adapted from zombie-mermaid (github.com/dfadler/zombie-mermaid, commit dc99060), MIT License, Copyright (c) 2026 Craft Docs, Copyright (c) 2026 Dustin Fadler.
//
// Checks for sequence diagrams.

import { hintAt, OpenerStack, stripQuoted } from './common.js'
import { DECLARATION, lifecycleHints } from './sequence-lifecycle.js'
import type { SourceLine, SyntaxCheck, SyntaxHint } from './hint.js'

const ARROW = /(-{1,2}>>|-{1,2}>|-{1,2}x|-{1,2}\))/
// A keyword counts only before white space or the line end: `alternative->>B` and `box->>B` are messages.
const KEYWORD =
  /^(participant|actor|alt|else|opt|loop|par|and|critical|option|break|rect|box|end|note|activate|deactivate|autonumber|title|create|destroy|links?|properties|details)(?=\s|$)/i
const OPENER = /^(alt|opt|loop|par|critical|break|rect|box)(?=\s|$)(.*)$/i

/** Hints for one line: a message with a missing part, or a line of no known kind. Keyword lines hold free text and are not read as messages. */
function lineHints(src: SourceLine): SyntaxHint[] {
  const line = src.text.trim()
  if (KEYWORD.test(line)) return []
  const bare = stripQuoted(line)
  const arrow = bare.match(ARROW)
  if (!arrow) return [hintAt(src, 'Line not understood.')]

  const before = bare.slice(0, arrow.index)
  const after = bare.slice(arrow.index! + arrow[0].length)
  if (/^[>)]/.test(after)) return [malformedArrowHint(src, arrow[0] + after[0])]
  const target = after.split(':')[0]!.replace(/^[+-]/, '').trim()
  if (before.trim() === '') return [hintAt(src, 'Message without sender.')]
  if (target === '') return [hintAt(src, 'Message without receiver.')]
  if (!after.includes(':')) return [hintAt(src, 'Message without a colon before the text.')]
  return []
}

function unclosedBlockHint(opener: SourceLine): SyntaxHint {
  const [, keyword, rest] = opener.text.trim().match(OPENER)!
  const name = keyword!.toLowerCase() === 'box' && rest!.trim() !== '' ? `box ${rest!.trim()}` : keyword!.toLowerCase()
  return hintAt(opener, `Unclosed "${name}" block, expected a matching "end" before the diagram ends.`)
}

function malformedArrowHint(src: SourceLine, token: string): SyntaxHint {
  return hintAt(
    src,
    `Malformed sequence-diagram arrow "${token}", it is not a recognized arrow. Expected one of: ->, -->, ->>, -->>, -x, --x, -), --), <<->>, <<-->>.`,
  )
}

const NESTED_BOX_MESSAGE = 'A box cannot be nested inside another box, close the open box with "end" first.'
const SURPLUS_END_MESSAGE =
  '"end" does not match any open block ("loop"/"alt"/"opt"/"par"/"critical"/"break"/"rect") or "box", nothing is currently open to close.'

function isBoxOpener(opener: SourceLine): boolean {
  return /^box(?=\s|$)/i.test(opener.text.trim())
}

/** Hint for a participant declared inside a box although an earlier box already holds it. */
function boxMemberHint(src: SourceLine, boxes: Map<string, string>, blocks: OpenerStack): SyntaxHint[] {
  const open = blocks.unclosed().find(isBoxOpener)
  const id = src.text.trim().match(DECLARATION)?.[1]
  if (!open || !id) return []
  const current = boxTitleOf(open)
  const earlier = boxes.get(id)
  boxes.set(id, earlier ?? current)
  if (earlier === undefined || earlier === current) return []
  return [hintAt(src, `A same participant should only be defined in one box: ${id} can't be in '${earlier}' and in '${current}' at the same time.`)]
}

function boxTitleOf(opener: SourceLine): string {
  return opener.text.trim().replace(/^box\s*/i, '') || `box in line ${opener.line}`
}

export const checkSequence: SyntaxCheck = lines => {
  const hints: SyntaxHint[] = []
  const blocks = new OpenerStack()
  const boxMembers = new Map<string, string>()
  for (const src of lines) {
    hints.push(...lineHints(src))
    const line = src.text.trim()
    if (isBoxOpener(src) && blocks.unclosed().some(isBoxOpener)) hints.push(hintAt(src, NESTED_BOX_MESSAGE))
    hints.push(...boxMemberHint(src, boxMembers, blocks))
    if (OPENER.test(line)) blocks.push(src)
    if (/^end$/i.test(line) && !blocks.close()) hints.push(hintAt(src, SURPLUS_END_MESSAGE))
  }
  return [...hints, ...lifecycleHints(lines), ...blocks.unclosed().map(unclosedBlockHint)]
}
