// ============================================================================
// State pseudo-state renderers — UML start and end states
// ============================================================================

import type { Canvas, DrawingCoord } from '../../../core/types.js'
import type { Direction } from '../graph-types.js'
import { Up, Down, Left, Right, dirEquals } from '../graph-types.js'
import { mkCanvas } from '../../../core/canvas.js'
import type { ShapeRenderer, ShapeDimensions, ShapeRenderOptions } from './types.js'

/** A renderer that draws its shape on its own canvas. */
export type DrawnShapeRenderer = ShapeRenderer & Required<Pick<ShapeRenderer, 'render'>>

/** Characters of a 5x3 state box: corners, horizontal and vertical edge, centered symbol. */
interface StateBoxChars {
  tl: string
  tr: string
  bl: string
  br: string
  h: string
  v: string
  symbol: string
}

const START_UNICODE: StateBoxChars = { tl: '╭', tr: '╮', bl: '╰', br: '╯', h: '─', v: '│', symbol: '●' }
const START_ASCII: StateBoxChars = { tl: '.', tr: '.', bl: '\'', br: '\'', h: '-', v: '|', symbol: '*' }
const CHOICE_UNICODE: StateBoxChars = { ...START_UNICODE, symbol: '◇' }
const CHOICE_ASCII: StateBoxChars = { ...START_ASCII, symbol: '?' }
const END_UNICODE: StateBoxChars = { tl: '╔', tr: '╗', bl: '╚', br: '╝', h: '═', v: '║', symbol: '◎' }
const END_ASCII: StateBoxChars = { tl: '#', tr: '#', bl: '#', br: '#', h: '=', v: '#', symbol: '*' }

/** The symbol a choice pseudo-state shows in place of a name. */
export function choiceSymbol(useAscii: boolean): string {
  return (useAscii ? CHOICE_ASCII : CHOICE_UNICODE).symbol
}

/** Draw a 5x3 state box (start or end pseudo-state) with the given characters. */
function renderStateBox(dimensions: ShapeDimensions, chars: StateBoxChars): Canvas {
  const { width, height } = dimensions
  const canvas = mkCanvas(width - 1, height - 1)

  const centerX = Math.floor(width / 2)  // = 2

  canvas[0]![0] = chars.tl
  canvas[1]![0] = chars.h
  canvas[2]![0] = chars.h
  canvas[3]![0] = chars.h
  canvas[4]![0] = chars.tr

  canvas[0]![1] = chars.v
  canvas[centerX]![1] = chars.symbol
  canvas[4]![1] = chars.v

  canvas[0]![2] = chars.bl
  canvas[1]![2] = chars.h
  canvas[2]![2] = chars.h
  canvas[3]![2] = chars.h
  canvas[4]![2] = chars.br

  return canvas
}

/**
 * State start pseudo-state renderer — filled circle in rounded box.
 * Renders as:
 *   ╭───╮
 *   │ ● │   (Unicode)
 *   ╰───╯
 *
 *   .---.
 *   | * |   (ASCII)
 *   '---'
 *
 * This represents the UML initial pseudo-state.
 */
export const stateStartRenderer: DrawnShapeRenderer = {
  getDimensions(_label: string, _options: ShapeRenderOptions): ShapeDimensions {
    // Start state is a 5x3 rounded box with centered symbol
    const width = 5
    const height = 3

    return {
      width,
      height,
      labelArea: { x: 2, y: 1, width: 1, height: 1 },
      gridColumns: [1, 3, 1],
      gridRows: [1, 1, 1],
    }
  },

  render(_label: string, dimensions: ShapeDimensions, options: ShapeRenderOptions): Canvas {
    // Unicode rounded box with filled circle: ╭───╮ │ ● │ ╰───╯
    // ASCII rounded box: .---. | * | '---'
    return renderStateBox(dimensions, options.useAscii ? START_ASCII : START_UNICODE)
  },

  getAttachmentPoint(
    dir: Direction,
    dimensions: ShapeDimensions,
    baseCoord: DrawingCoord
  ): DrawingCoord {
    const { width, height } = dimensions
    const centerX = baseCoord.x + Math.floor(width / 2)
    const centerY = baseCoord.y + Math.floor(height / 2)

    if (dirEquals(dir, Up)) return { x: centerX, y: baseCoord.y }
    if (dirEquals(dir, Down)) return { x: centerX, y: baseCoord.y + height - 1 }
    if (dirEquals(dir, Left)) return { x: baseCoord.x, y: centerY }
    if (dirEquals(dir, Right)) return { x: baseCoord.x + width - 1, y: centerY }
    // All diagonals and middle point to center
    return { x: centerX, y: centerY }
  },
}

/**
 * State end pseudo-state renderer — bullseye in double-bordered box.
 * Renders as:
 *   ╔═══╗
 *   ║ ◎ ║   (Unicode)
 *   ╚═══╝
 *
 *   #===#
 *   # * #   (ASCII)
 *   #===#
 *
 * This represents the UML final state. The double border distinguishes it
 * from the start state's single rounded border.
 */
export const stateEndRenderer: DrawnShapeRenderer = {
  getDimensions(_label: string, _options: ShapeRenderOptions): ShapeDimensions {
    // End state is a 5x3 double-bordered box with centered symbol
    const width = 5
    const height = 3

    return {
      width,
      height,
      labelArea: { x: 2, y: 1, width: 1, height: 1 },
      gridColumns: [1, 3, 1],
      gridRows: [1, 1, 1],
    }
  },

  render(_label: string, dimensions: ShapeDimensions, options: ShapeRenderOptions): Canvas {
    // Unicode double-bordered box with bullseye: ╔═══╗ ║ ◎ ║ ╚═══╝
    // ASCII double-bordered box: #===# # * # #===#
    return renderStateBox(dimensions, options.useAscii ? END_ASCII : END_UNICODE)
  },

  getAttachmentPoint(
    dir: Direction,
    dimensions: ShapeDimensions,
    baseCoord: DrawingCoord
  ): DrawingCoord {
    const { width, height } = dimensions
    const centerX = baseCoord.x + Math.floor(width / 2)
    const centerY = baseCoord.y + Math.floor(height / 2)

    if (dirEquals(dir, Up)) return { x: centerX, y: baseCoord.y }
    if (dirEquals(dir, Down)) return { x: centerX, y: baseCoord.y + height - 1 }
    if (dirEquals(dir, Left)) return { x: baseCoord.x, y: centerY }
    if (dirEquals(dir, Right)) return { x: baseCoord.x + width - 1, y: centerY }
    // All diagonals and middle point to center
    return { x: centerX, y: centerY }
  },
}

/**
 * State choice pseudo-state renderer — hollow diamond in rounded box.
 * Same 5x3 box as the start state, but it docks edges like a plain box
 * (several per side), so it has the default attachment points.
 *   ╭───╮
 *   │ ◇ │
 *   ╰───╯
 */
export const stateChoiceRenderer: DrawnShapeRenderer = {
  getDimensions: stateStartRenderer.getDimensions,

  render(_label: string, dimensions: ShapeDimensions, options: ShapeRenderOptions): Canvas {
    return renderStateBox(dimensions, options.useAscii ? CHOICE_ASCII : CHOICE_UNICODE)
  },

  getAttachmentPoint: stateStartRenderer.getAttachmentPoint,
}

/**
 * The dimensions of a fork or join: a cell that holds nothing along the flow
 * and as wide across it as the smallest box (5 characters, like a start
 * state): the shortest bar fits into it. The bar itself is drawn after the
 * edges (see fork-bars.ts). `flow` is the direction the graph is laid out in.
 */
export function barDimensions(flow: 'LR' | 'TD'): ShapeDimensions {
  const across: [number, number, number] = [1, 3, 1]
  const along: [number, number, number] = [0, 0, 0]
  const lr = flow === 'LR'
  return {
    width: lr ? 1 : 5,
    height: lr ? 5 : 1,
    labelArea: { x: 0, y: 0, width: 0, height: 0 },
    gridColumns: lr ? along : across,
    gridRows: lr ? across : along,
  }
}

/**
 * State fork and join renderer: nothing is drawn with the box (the bar comes
 * after the edges), it only holds the place of the bar. The edges dock like
 * those of a start state: on the middle of a side.
 */
export const stateBarRenderer: ShapeRenderer = {
  getDimensions: () => barDimensions('TD'),
  getAttachmentPoint: stateStartRenderer.getAttachmentPoint,
}
