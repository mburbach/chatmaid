// ============================================================================
// Pie character sets
//
// The bar characters. ASCII has no half character, its bars are rounded to
// whole characters.
// ============================================================================

import type { RenderConfig } from '../../core/types.js'

export interface Charset {
  full: string
  /** Undefined if the set has no half character. */
  half: string | undefined
}

const UNICODE: Charset = { full: '█', half: '▌' }
const ASCII: Charset = { full: '#', half: undefined }

export function charsetFor(config: RenderConfig): Charset {
  return config.useAscii ? ASCII : UNICODE
}
