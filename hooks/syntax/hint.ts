// The shared types of the syntax checks.

import type { DiagramConfig } from '../../engine/core/directives.js'

export type SyntaxHint = {
  /** 1-based line in the normalized text (1 = header line). */
  line: number
  message: string
}

/** A line after the header line, raw (not trimmed), with its line number as in SyntaxHint. */
export type SourceLine = {
  line: number
  text: string
}

/** One check of a diagram kind. It gets the non-blank, non-comment lines after the header and, for the few checks that need it, the header line itself. `config` holds the settings of the diagram (see engine/core/directives.ts). */
export type SyntaxCheck = (lines: SourceLine[], header?: string, config?: DiagramConfig) => SyntaxHint[]
