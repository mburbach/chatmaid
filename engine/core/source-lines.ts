// ============================================================================
// Source lines — the trimmed lines of a diagram's text
//
// Every kind of diagram parses line by line. Blank lines and %% comments carry
// no meaning, so they are dropped before the parser sees the text.
// ============================================================================

/** The trimmed, non-empty lines of the text, without %% comment lines. */
export function sourceLines(text: string): string[] {
  return text
    .split('\n')
    .map(line => line.trim())
    .filter(line => line.length > 0 && !line.startsWith('%%'))
}
