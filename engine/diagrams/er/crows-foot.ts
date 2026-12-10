// ============================================================================
// ER diagrams — crow's foot markers
//
// The characters drawn next to a box where a relationship ends.
// ============================================================================

import type { Cardinality } from './types.js'

/**
 * Marker of a horizontal relationship, two characters wide. Read from the box
 * on the left: exactly one `─╫`, zero or one `┼○`, one or more `>┼`, zero or
 * more `>○`. Next to a box on the right (`isRight`) the marker is mirrored.
 */
export function getCrowsFootChars(card: Cardinality, useAscii: boolean, isRight = false): string {
  const left: Record<Cardinality, string> = useAscii
    ? { 'one': '||', 'zero-one': '|o', 'many': '>|', 'zero-many': '>o' }
    : { 'one': '─╫', 'zero-one': '┼○', 'many': '>┼', 'zero-many': '>○' }
  const chars = left[card]
  if (!isRight) return chars
  return [...chars].reverse().join('').replace('>', '<')
}

/**
 * Marker of a vertical relationship, two characters stacked, read from top to
 * bottom. With `atUpper` the marker hangs below the upper box, otherwise it is
 * mirrored and stands on the lower box.
 */
export function getVerticalCrowsFootChars(card: Cardinality, useAscii: boolean, atUpper: boolean): string[] {
  const upper: Record<Cardinality, string[]> = useAscii
    ? { 'one': ['|', '='], 'zero-one': ['+', 'o'], 'many': ['V', '+'], 'zero-many': ['V', 'o'] }
    : { 'one': ['│', '╪'], 'zero-one': ['┼', '○'], 'many': ['∨', '┼'], 'zero-many': ['∨', '○'] }
  const chars = upper[card]
  if (atUpper) return chars
  return [...chars].reverse().map(ch => (ch === 'V' ? '^' : ch === '∨' ? '∧' : ch))
}
