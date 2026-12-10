// ============================================================================
// XY chart character sets
//
// The box-drawing characters of the Unicode style and their plain ASCII
// fallbacks. Corner names say which way the corner points, e.g. cornerTL is
// the top-left corner (a line going down and right).
// ============================================================================

import type { RenderConfig } from '../../core/types.js'

const UNICODE = {
  hLine: '─',
  vLine: '│',
  origin: '┼',
  yTick: '┤',
  xTick: '┬',
  bar: '█',
  grid: '·',
  cornerTL: '╭',  // top-left: down+right
  cornerTR: '╮',  // top-right: down+left
  cornerBL: '╰',  // bottom-left: up+right
  cornerBR: '╯',  // bottom-right: up+left
} as const

const ASCII = {
  hLine: '-',
  vLine: '|',
  origin: '+',
  yTick: '+',
  xTick: '+',
  bar: '#',
  grid: '.',
  cornerTL: '+',
  cornerTR: '+',
  cornerBL: '+',
  cornerBR: '+',
} as const

export type Charset = typeof UNICODE | typeof ASCII

export function charsetFor(config: RenderConfig): Charset {
  return config.useAscii ? ASCII : UNICODE
}
