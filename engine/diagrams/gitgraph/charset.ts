// ============================================================================
// GitGraph character sets
//
// The Unicode characters and their ASCII fallbacks, with the same lane
// spacing in both. A fork or a merge is a horizontal link between two lanes:
//
//   Unicode          ASCII
//   ├─────╮          +-----.     fork: a tee on the parent lane, a corner on the new lane
//   ◉─────╯          @-----'     merge: the commit, a corner on the merged lane
//   ├──┬──╮          +--+--.     several branches from one commit
//
// A link that crosses a lane meets it with `cross` (┼ or +). Where a lane
// meets a link, the glyph follows the arms the lane has (`joint`). In ASCII
// every junction of three or four arms is `+`.
// ============================================================================

import type { RenderConfig } from '../../core/types.js'
import type { CommitKind } from './types.js'

/** The directions a lane has at a link; `up` is toward the older commits. */
export interface Arms {
  up: boolean
  down: boolean
  left: boolean
  right: boolean
}

export interface Charset {
  symbols: Record<CommitKind, string>
  hLine: string
  vLine: string
  cross: string
  /** The glyph for a lane with these arms. */
  joint(arms: Arms): string
}

/** The arms as a key: the letters u, d, l, r of the arms that are set. */
function armsKey({ up, down, left, right }: Arms): string {
  return (up ? 'u' : '') + (down ? 'd' : '') + (left ? 'l' : '') + (right ? 'r' : '')
}

const UNICODE_JOINTS: Record<string, string> = {
  ul: '╯', ur: '╰', dl: '╮', dr: '╭',
  udl: '┤', udr: '├', ulr: '┴', dlr: '┬', udlr: '┼',
}

const UNICODE: Charset = {
  symbols: { normal: '●', reverse: '⊗', highlight: '■', merge: '◉', 'cherry-pick': '◎' },
  hLine: '─',
  vLine: '│',
  cross: '┼',
  joint: arms => UNICODE_JOINTS[armsKey(arms)] ?? '│',
}

const ASCII: Charset = {
  symbols: { normal: 'o', reverse: 'x', highlight: '#', merge: '@', 'cherry-pick': '*' },
  hLine: '-',
  vLine: '|',
  cross: '+',
  joint: arms => {
    const key = armsKey(arms)
    if (key.length >= 3) return '+'
    return key.startsWith('u') ? "'" : '.'
  },
}

export function charsetFor(config: RenderConfig): Charset {
  return config.useAscii ? ASCII : UNICODE
}
