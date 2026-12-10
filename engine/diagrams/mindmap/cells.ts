// ============================================================================
// Mindmap cells
//
// A row of the picture is a list of cells: a piece of text, a piece of the
// connecting lines or blanks, each with its role. Mirroring a row for the left
// side reverses the cells and turns the connector cells around.
// ============================================================================

import type { Role } from '../../core/picture.js'
import type { Charset } from './charset.js'

export interface Cell {
  text: string
  role: Role
  /** Part of the connecting lines: it is mirrored on the left side, texts are not. */
  connector: boolean
}

export type Row = Cell[]

/** Display width of a text. */
export const widthOf = (text: string) => [...text].length

export const rowWidth = (row: Row) => row.reduce((sum, cell) => sum + widthOf(cell.text), 0)

export const textCell = (text: string, role: Role): Cell => ({ text, role, connector: false })

export const connectorCell = (text: string, role: Role): Cell => ({ text, role, connector: true })

export const blankCell = (width: number): Cell => ({ text: ' '.repeat(width), role: 'plain', connector: false })

function mirrorCell(cell: Cell, charset: Charset): Cell {
  if (!cell.connector) return cell
  const text = [...cell.text].reverse().map(char => charset.mirror[char] ?? char).join('')
  return { ...cell, text }
}

/** The row as seen in a mirror: the last cell first, connectors turned around. */
export function mirrorRow(row: Row, charset: Charset): Row {
  return row.map(cell => mirrorCell(cell, charset)).reverse()
}

/** The row with blanks in front, so that it is `width` wide. */
export function padLeft(row: Row, width: number): Row {
  return [blankCell(width - rowWidth(row)), ...row]
}
