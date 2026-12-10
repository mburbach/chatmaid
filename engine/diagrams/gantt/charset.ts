// ============================================================================
// Gantt character sets
//
// The Unicode characters and their ASCII fallbacks. Bars say their state in
// the character, so the picture reads without color:
//
//   Unicode  ASCII
//   ▒        :       done
//   ▓        =       active
//   █        #       normal
//   █        !       crit (normal ones in ASCII are told apart from crit)
//   ◆        *       milestone
// ============================================================================

import type { RenderConfig } from '../../core/types.js'

export type BarKind = 'done' | 'active' | 'crit' | 'normal'

export interface Charset {
  bars: Record<BarKind, string>
  milestone: string
  /** The dotted line of a tick through the task rows. */
  grid: string
  axis: string
  /** The mark of a tick on the axis. */
  tick: string
}

const UNICODE: Charset = {
  bars: { done: '▒', active: '▓', crit: '█', normal: '█' },
  milestone: '◆',
  grid: '┊',
  axis: '─',
  tick: '┬',
}

const ASCII: Charset = {
  bars: { done: ':', active: '=', crit: '!', normal: '#' },
  milestone: '*',
  grid: '.',
  axis: '-',
  tick: '+',
}

export function charsetFor(config: RenderConfig): Charset {
  return config.useAscii ? ASCII : UNICODE
}
