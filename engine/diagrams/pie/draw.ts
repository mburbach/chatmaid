// ============================================================================
// Pie drawing
//
// The title and a blank row, then one row per slice: indent, name, bar, share
// and with `showData` the value. The columns are as wide as their longest entry.
// ============================================================================

import type { Picture, Role, Segment } from '../../core/picture.js'
import type { SliceRow } from './layout.js'
import { BAR_WIDTH } from './layout.js'
import { TEXT_ROLE, sliceRole } from './roles.js'

const INDENT = '  '
/** Blanks between the name and the bar. */
const NAME_GAP = '  '
/** Blanks between the bar column and the share, and between the share and the value. */
const COLUMN_GAP = '   '

const width = (text: string) => [...text].length
const padEnd = (text: string, to: number) => text + ' '.repeat(to - width(text))
const padStart = (text: string, to: number) => ' '.repeat(to - width(text)) + text

const segment = (text: string, role: Role = 'plain'): Segment => ({ text, role })

function drawRow(row: SliceRow, index: number, columns: { label: number; percent: number; value: number }): Segment[] {
  const role = sliceRole(index)
  const segments = [
    segment(INDENT),
    segment(padEnd(row.label, columns.label), role),
    segment(NAME_GAP),
    segment(row.bar, role),
    segment(' '.repeat(BAR_WIDTH - width(row.bar)) + COLUMN_GAP),
    segment(padStart(row.percent, columns.percent), TEXT_ROLE),
  ]
  if (row.value !== undefined) segments.push(segment(COLUMN_GAP + padStart(row.value, columns.value), TEXT_ROLE))
  return segments
}

export function drawPie(title: string | undefined, rows: SliceRow[]): Picture {
  const widest = (texts: string[]) => Math.max(0, ...texts.map(width))
  const columns = {
    label: widest(rows.map(row => row.label)),
    percent: widest(rows.map(row => row.percent)),
    value: widest(rows.map(row => row.value ?? '')),
  }
  const head: Picture = title === undefined ? [] : [[segment(title, TEXT_ROLE)], []]
  return [...head, ...rows.map((row, i) => drawRow(row, i, columns))]
}
