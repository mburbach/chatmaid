// ============================================================================
// ASCII renderer — multi-line text utilities
//
// Shared utilities for handling multi-line labels (containing \n from <br> tags)
// in ASCII/Unicode rendering. Provides consistent text splitting, sizing, and
// centered rendering across all diagram types.
// ============================================================================

/**
 * Normalize label text: strip surrounding quotes, convert <br> tags and
 * literal \n sequences to newline characters. Strips sub, sup, small and mark
 * tags. Markdown marks are left alone: see markdown-label.ts for where they
 * are read.
 */
export function normalizeBrTags(label: string): string {
  // Strip surrounding double quotes (Mermaid uses them for special chars in labels)
  const unquoted = label.startsWith('"') && label.endsWith('"') ? label.slice(1, -1) : label
  return unquoted
    .replace(/<br\s*\/?>/gi, '\n')
    .replace(/\\n/g, '\n')
    .replace(/<\/?(?:sub|sup|small|mark)\s*>/gi, '')
}

/**
 * Split a label into lines.
 * Labels are already normalized by parsers (br tags → \n).
 */
export function splitLines(label: string): string[] {
  return label.split('\n')
}

/**
 * Get the maximum line width for sizing calculations.
 * Used to determine column widths for multi-line labels.
 */
export function maxLineWidth(label: string): number {
  const lines = splitLines(label)
  return Math.max(...lines.map(l => l.length), 0)
}

/**
 * Get the number of lines for height calculations.
 * Used to determine row heights for multi-line labels.
 */
export function lineCount(label: string): number {
  return splitLines(label).length
}

/** The line broken at blanks into pieces of at most `width` characters, as far as its words allow. */
function wrapWords(line: string, width: number): string[] {
  const rows: string[] = []
  for (const word of line.split(' ')) {
    const last = rows.length - 1
    if (last >= 0 && rows[last]!.length + 1 + word.length <= width) rows[last] += ' ' + word
    else rows.push(word)
  }
  return rows
}

/** The label with every line broken at blanks to at most `width` characters, as far as its words allow. */
export function wrapLabel(label: string, width: number): string {
  return splitLines(label).flatMap(line => wrapWords(line, width)).join('\n')
}
