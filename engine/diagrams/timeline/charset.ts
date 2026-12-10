// ============================================================================
// Timeline character sets
//
// The Unicode characters and their ASCII fallbacks. `branch` leaves the axis
// for an event, `last` ends the list of events of a time point.
// ============================================================================

import type { RenderConfig } from '../../core/types.js'

const UNICODE = {
  dot: '●',
  hLine: '─',
  vLine: '│',
  arrowRight: '▶',
  arrowDown: '▼',
  branch: '├',
  last: '└',
  cornerTL: '┌',
  cornerTR: '┐',
} as const

const ASCII = {
  dot: 'o',
  hLine: '-',
  vLine: '|',
  arrowRight: '>',
  arrowDown: 'v',
  branch: '+',
  last: '+',
  cornerTL: '+',
  cornerTR: '+',
} as const

export type Charset = typeof UNICODE | typeof ASCII

export function charsetFor(config: RenderConfig): Charset {
  return config.useAscii ? ASCII : UNICODE
}
