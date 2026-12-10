// ============================================================================
// Mindmap character sets
//
// The Unicode characters and their ASCII fallbacks. In ASCII every corner
// and tee is a `+`, so a mirrored glyph is the glyph itself.
// ============================================================================

import type { RenderConfig } from '../../core/types.js'
import type { Shape } from './types.js'

/** The characters of the column that joins a parent to its children. */
export interface Connector {
  horizontal: string
  vertical: string
  /** The first child, last child and a child between them. */
  first: string
  last: string
  middle: string
  /** The row of the parent where no child is. */
  parent: string
  /** The row of the parent where it is also the row of the first, last or a middle child. */
  parentFirst: string
  parentLast: string
  parentMiddle: string
}

export interface BoxChars {
  topLeft: string
  topRight: string
  bottomLeft: string
  bottomRight: string
  horizontal: string
  vertical: string
}

export interface Charset {
  connector: Connector
  squareBox: BoxChars
  roundBox: BoxChars
  /** Marks around the text of a node that is not the root, by shape. */
  brackets: Record<Shape, [string, string]>
  /** What a glyph becomes when the picture is turned around the vertical axis. */
  mirror: Record<string, string>
}

const brackets = (hexagon: [string, string]): Charset['brackets'] => ({
  plain: ['', ''],
  square: ['[', ']'],
  round: ['(', ')'],
  circle: ['((', '))'],
  bang: ['(', ')'],
  cloud: ['(', ')'],
  hexagon,
})

const UNICODE: Charset = {
  connector: {
    horizontal: '─', vertical: '│',
    first: '┌', last: '└', middle: '├', parent: '┤',
    parentFirst: '┬', parentLast: '┴', parentMiddle: '┼',
  },
  squareBox: { topLeft: '┌', topRight: '┐', bottomLeft: '└', bottomRight: '┘', horizontal: '─', vertical: '│' },
  roundBox: { topLeft: '╭', topRight: '╮', bottomLeft: '╰', bottomRight: '╯', horizontal: '─', vertical: '│' },
  brackets: brackets(['⟨', '⟩']),
  mirror: { '┌': '┐', '┐': '┌', '└': '┘', '┘': '└', '├': '┤', '┤': '├' },
}

const ASCII_BOX: BoxChars = { topLeft: '+', topRight: '+', bottomLeft: '+', bottomRight: '+', horizontal: '-', vertical: '|' }

const ASCII: Charset = {
  connector: {
    horizontal: '-', vertical: '|',
    first: '+', last: '+', middle: '+', parent: '+',
    parentFirst: '+', parentLast: '+', parentMiddle: '+',
  },
  squareBox: ASCII_BOX,
  roundBox: ASCII_BOX,
  brackets: brackets(['<', '>']),
  mirror: {},
}

export function charsetFor(config: RenderConfig): Charset {
  return config.useAscii ? ASCII : UNICODE
}
