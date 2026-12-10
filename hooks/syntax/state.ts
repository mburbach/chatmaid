// Message texts adapted from zombie-mermaid (github.com/dfadler/zombie-mermaid, commit dc99060), MIT License, Copyright (c) 2026 Craft Docs, Copyright (c) 2026 Dustin Fadler.
//
// Checks for state diagrams.

import { hintAt, OpenerStack, trackBraces, unclosedBraceHints, stripQuoted } from './common.js'
import { readNoteAt } from '../../engine/diagrams/flowchart/parse-state-notes.js'
import { edgeHints } from './flowchart.js'
import type { SourceLine, SyntaxCheck, SyntaxHint } from './hint.js'

/** `note right of X` without a colon: the text follows on the next lines up to `end note`. */
const NOTE_BLOCK_OPENER = /^note\s+(?:left|right)\s+of\s+(\S+)\s*$/i

/** The trimmed texts of the lines, as the engine reads them. */
function trimmed(lines: SourceLine[]): string[] {
  return lines.map(src => src.text.trim())
}

/**
 * The lines that are not part of a note. The engine reads notes with
 * readNoteAt, so their text is free text: no brackets, arrows or quotation
 * marks to check.
 */
export function withoutNotes(lines: SourceLine[]): SourceLine[] {
  const texts = trimmed(lines)
  const kept: SourceLine[] = []
  for (let index = 0; index < lines.length; ) {
    const note = readNoteAt(texts, index)
    if (note) index += note.lineCount
    else kept.push(lines[index++]!)
  }
  return kept
}

/** A hint for every note block opener the engine does not read as a note: no `end note` for it. */
function unterminatedNoteHints(lines: SourceLine[]): SyntaxHint[] {
  const texts = trimmed(lines)
  return lines.flatMap((src, index) => {
    const opener = texts[index]!.match(NOTE_BLOCK_OPENER)
    return opener && !readNoteAt(texts, index) ? [hintAt(src, `Unterminated note block for state "${opener[1]}": missing "end note".`)] : []
  })
}

export const checkState: SyntaxCheck = lines => {
  const hints: SyntaxHint[] = []
  const braces = new OpenerStack()
  for (const src of withoutNotes(lines)) {
    hints.push(...edgeHints(src, 'state'))
    hints.push(...trackBraces(braces, src, stripQuoted(src.text.trim())))
  }
  return [...hints, ...unclosedBraceHints(braces), ...unterminatedNoteHints(lines)]
}
