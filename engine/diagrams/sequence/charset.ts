// ============================================================================
// Sequence diagram character set
//
// The box-drawing characters of one drawing, in Unicode or plain ASCII.
// Passed to the draw functions instead of a pile of loose variables.
// ============================================================================

import type { ArrowHead } from './types.js'

export interface Charset {
  ascii: boolean
  h: string
  v: string
  tl: string
  tr: string
  bl: string
  br: string
  /** Top junction on a lifeline (box bottom edge). */
  jt: string
  /** Bottom junction on a lifeline (box top edge). */
  jb: string
  /** Crossing of a lifeline with a box frame edge. */
  cross: string
  /** Left junction. */
  jl: string
  /** Right junction. */
  jr: string
  /** Line character of dashed messages. */
  dashedMessage: string
  /** Line character of block dividers. */
  dividerLine: string
  /** Top-right and bottom-right corner of a self-message loop. */
  loopTop: string
  loopBottom: string
  /** End of a message with a cross (`-x`). */
  crossHead: string
  /** End of a lifeline after `destroy`. */
  destroyMark: string
}

export function charsetFor(useAscii: boolean): Charset {
  const pick = (ascii: string, unicode: string) => (useAscii ? ascii : unicode)
  return {
    ascii: useAscii,
    h: pick('-', '─'),
    v: pick('|', '│'),
    tl: pick('+', '┌'),
    tr: pick('+', '┐'),
    bl: pick('+', '└'),
    br: pick('+', '┘'),
    jt: pick('+', '┬'),
    jb: pick('+', '┴'),
    cross: pick('+', '┼'),
    jl: pick('+', '├'),
    jr: pick('+', '┤'),
    dashedMessage: pick('.', '╌'),
    dividerLine: pick('-', '╌'),
    loopTop: pick('+', '┐'),
    loopBottom: pick('+', '┘'),
    crossHead: pick('x', 'x'),
    destroyMark: pick('X', '✕'),
  }
}

/** Arrow head pointing left or right, filled or open, or the cross at the end of a line. Lines without head are drawn by the caller. */
export function arrowHead(cs: Charset, direction: 'left' | 'right', kind: Exclude<ArrowHead, 'none'>): string {
  if (kind === 'cross') return cs.crossHead
  const filled = kind === 'filled'
  if (cs.ascii) return direction === 'right' ? '>' : '<'
  if (direction === 'right') return filled ? '▶' : '▷'
  return filled ? '◀' : '◁'
}
