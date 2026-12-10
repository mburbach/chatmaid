// Roles: what each character of a picture is (label, border, arrow …).
// The engine hands them out with the picture; this file adds the row helpers
// the mod needs.

import type { Segment } from '../engine/index.js'

export type { Role, Segment } from '../engine/index.js'

/** Removes trailing whitespace, also across segment boundaries. */
export function trimRowEnd(row: Segment[]): Segment[] {
  const out = row.map(seg => ({ ...seg }))
  while (out.length > 0) {
    const last = out[out.length - 1]!
    last.text = last.text.replace(/[ \t]+$/, '')
    if (last.text !== '') break
    out.pop()
  }
  return out
}

/** The plain text of a row. */
export function rowText(row: Segment[]): string {
  return row.map(seg => seg.text).join('')
}
