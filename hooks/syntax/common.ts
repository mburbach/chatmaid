// Message texts adapted from zombie-mermaid (github.com/dfadler/zombie-mermaid, commit dc99060), MIT License, Copyright (c) 2026 Craft Docs, Copyright (c) 2026 Dustin Fadler.
//
// Helpers shared by the checks of several diagram kinds.

import { clip } from '../../engine/core/clip.js'
import type { SourceLine, SyntaxHint } from './hint.js'

/** Blanks out quoted text so that brackets inside do not count. */
export function stripQuoted(line: string): string {
  return line.replace(/"[^"]*"/g, '""')
}

export function count(text: string, ch: string): number {
  return text.split(ch).length - 1
}

/** The trimmed line for use inside a message, cut to 60 characters. */
export function show(line: string): string {
  return clip(line)
}

export function hintAt(src: SourceLine, message: string): SyntaxHint {
  return { line: src.line, message }
}

/** Hints for a line with an odd number of quotation marks. */
export function quotationHints(src: SourceLine): SyntaxHint[] {
  return count(src.text, '"') % 2 === 1 ? [hintAt(src, 'Quotation mark not closed.')] : []
}

/** Openers (of a block or a curly brace) that still wait for their closer. */
export class OpenerStack {
  private readonly openers: SourceLine[] = []

  get size(): number {
    return this.openers.length
  }

  push(opener: SourceLine): void {
    this.openers.push(opener)
  }

  /** Closes the innermost opener. False if there is none: the closer is one too many. */
  close(): boolean {
    return this.openers.pop() !== undefined
  }

  /** The openers never closed, outermost first. */
  unclosed(): SourceLine[] {
    return [...this.openers]
  }
}

/**
 * Counts the curly braces of a line on the stack. Returns a hint for every
 * closing brace that has no opener.
 */
export function trackBraces(stack: OpenerStack, src: SourceLine, blockPart: string): SyntaxHint[] {
  const opening = count(blockPart, '{')
  const closing = count(blockPart, '}')
  for (let i = 0; i < opening; i++) stack.push(src)
  const surplus = Math.max(0, closing - stack.size)
  for (let i = 0; i < closing; i++) stack.close()
  return Array.from({ length: surplus }, () => hintAt(src, 'There is one curly brace } too many.'))
}

/** Hints for the curly braces never closed, at the line of the opener. */
export function unclosedBraceHints(stack: OpenerStack): SyntaxHint[] {
  return stack.unclosed().map(opener => hintAt(opener, 'A curly brace { is not closed.'))
}
