// ============================================================================
// ER diagrams — relationship labels
//
// Each function returns a drawer that runs after all relationships are
// drawn, so that no later line overwrites a label and labels can look for
// free room between the finished lines.
// ============================================================================

import type { ErRelationship } from './types.js'
import { splitLines } from '../../core/multiline-draw.js'
import type { LineCanvas } from '../../core/line-canvas.js'

export type LabelDrawer = () => void

/**
 * Label of a horizontal relationship, centered in the gap between the two
 * boxes, below the line. Clamped to the gap region [startX, endX] to avoid
 * overwriting box borders. Supports multi-line labels.
 */
export function horizontalLabel(canvas: LineCanvas, rel: ErRelationship, startX: number, endX: number, lineY: number): LabelDrawer {
  return () => {
    const lines = splitLines(rel.label)
    const gapMid = Math.floor((startX + endX) / 2)

    // Place lines below the relationship line (lineY + 1, lineY + 2, ...)
    for (let lineIdx = 0; lineIdx < lines.length; lineIdx++) {
      const line = lines[lineIdx]!
      const labelStart = Math.max(startX, gapMid - Math.floor(line.length / 2))
      const labelY = lineY + 1 + lineIdx
      // Ensure canvas is tall enough
      canvas.grow(Math.max(labelStart + line.length, 1), Math.max(labelY + 1, 1))
      for (let i = 0; i < line.length; i++) {
        const lx = labelStart + i
        if (lx >= startX && lx <= endX) {
          canvas.set(lx, labelY, line[i]!, 'text')
        }
      }
    }
  }
}

/**
 * Label of a jump from lx to rx in lane laneY. It goes right of the piece
 * at the left box if there is room (rows from the box bottom down to the
 * lane), else it goes below the horizontal
 * piece, else above it, else (single line only) into the line itself with a
 * space on each side. Each spot is searched from the middle outwards and
 * keeps two columns away from other characters. If there is no such spot,
 * the label goes below the piece anyway.
 */
export function jumpLabel(canvas: LineCanvas, rel: ErRelationship, lx: number, rx: number, laneY: number, lineH: string, boxBottomY: number): LabelDrawer {
  return () => {
    const lines = splitLines(rel.label)
    const width = Math.max(...lines.map(l => l.length))
    const mid = Math.floor((lx + rx) / 2) - Math.floor(width / 2)
    const xs: number[] = []
    for (let d = 0; d <= rx - lx; d++) {
      for (const x0 of d === 0 ? [mid] : [mid - d, mid + d]) {
        if (x0 >= lx + 2 && x0 + width <= rx - 1) xs.push(x0)
      }
    }
    if (placeBesideOwnLine(canvas, lines, width, lx, boxBottomY, laneY)) return
    const inCanvas = (y0: number) => y0 >= 0 && y0 + lines.length <= canvas.height
    for (const y0 of [laneY + 1, laneY - lines.length]) {
      const x0 = inCanvas(y0) ? xs.find(x => canvas.areaFree(x, y0, width, lines.length, 2)) : undefined
      if (x0 !== undefined) return canvas.writeLines(x0, y0, lines)
    }
    if (lines.length === 1) {
      const onOwnLine = (x0: number) => {
        for (let x = x0 - 1; x <= x0 + width; x++) if (canvas.at(x, laneY) !== lineH) return false
        return true
      }
      const x0 = xs.find(onOwnLine)
      if (x0 !== undefined) return canvas.writeLines(x0 - 1, laneY, [` ${lines[0]} `])
    }
    writeInEmptyCells(canvas, xs[0] ?? lx + 2, laneY + 1, lines)
  }
}

/** Where a vertical relationship runs, as drawn by drawVertical. */
interface VerticalLine {
  /** Column of the upper piece, below the upper box. */
  upperX: number
  /** Column of the lower piece, above the lower box. */
  lowerX: number
  /** First row below the upper box and last row above the lower box. */
  startY: number
  endY: number
  /** Last row of the upper piece. */
  upperEndY: number
  /** Row of the horizontal piece above the lower box (straight line: the middle). */
  midY: number
  /** False for a straight line without horizontal pieces. */
  bent: boolean
}

/**
 * Label of a vertical relationship in a free spot next to its own line: first
 * right of the upper piece, then right of the lower one, then left of each
 * (no. 16). Directly beyond the label on the far side of its own line, no
 * other line may lie, or it would be unclear which line the label belongs to
 * (no. 22). Without such a spot any free one will do, also further away
 * from the line, and without that the label goes beside the upper piece, but only into cells that are still
 * empty (a label never overwrites a line).
 */
export function verticalLabel(canvas: LineCanvas, rel: ErRelationship, v: VerticalLine): LabelDrawer {
  return () => {
    const lines = splitLines(rel.label)
    const width = Math.max(...lines.map(l => l.length))
    const isFree = (x0: number, y0: number, beyond?: number) =>
      x0 >= 1 && y0 >= 0 && y0 + lines.length - 1 <= v.endY &&
      canvas.areaFree(x0, y0, width, lines.length, 1, beyond === undefined ? [] : [beyond])
    // Candidates: [x, y, column beyond the own line on the far side].
    const candidates: Array<[number, number, number]> = []
    const upperRows: number[] = []
    for (let y = v.upperEndY - 1; y >= v.startY; y--) upperRows.push(y)
    const lowerRows: number[] = []
    if (v.bent) for (let y = v.midY + 1; y <= v.endY; y++) lowerRows.push(y)
    for (const y of upperRows) candidates.push([v.upperX + 2, y, v.upperX - 1])
    for (const y of lowerRows) candidates.push([v.lowerX + 2, y, v.lowerX - 1])
    for (const y of upperRows) candidates.push([v.upperX - 1 - width, y, v.upperX + 1])
    for (const y of lowerRows) candidates.push([v.lowerX - 1 - width, y, v.lowerX + 1])
    const fallbackY = (v.bent ? v.upperEndY - 1 : v.midY) - Math.floor((lines.length - 1) / 2)
    const shiftUp = Math.floor((lines.length - 1) / 2)
    const found =
      candidates.find(([x, y, beyond]) => isFree(x, y - shiftUp, beyond)) ??
      candidates.find(([x, y]) => isFree(x, y - shiftUp))
    const anywhere = found ?? nearestFreeSpot(v, upperRows.concat(lowerRows), (x, y) => isFree(x, y - shiftUp), width)
    if (anywhere) canvas.writeLines(anywhere[0], anywhere[1] - shiftUp, lines)
    else writeInEmptyCells(canvas, v.upperX + 2, fallbackY, lines)
  }
}

/** Write text lines from (x0, y0) on, skipping every cell that is not empty. */
function writeInEmptyCells(canvas: LineCanvas, x0: number, y0: number, lines: string[]): void {
  lines.forEach((line, i) => {
    const y = y0 + i
    if (y < 0) return
    for (let k = 0; k < line.length; k++) {
      const x = x0 + k
      canvas.grow(x + 1, y + 1)
      const ch = canvas.at(x, y)
      if (ch === undefined || ch === ' ') canvas.set(x, y, line[k]!, 'text')
    }
  })
}

/** Furthest distance from its line at which a label still looks like it belongs to it. */
const MAX_LABEL_DISTANCE = 60

/** The free spot next to the rows of a vertical line that lies nearest to its upper piece, right before left. */
function nearestFreeSpot(
  v: VerticalLine,
  rows: number[],
  isFree: (x: number, y: number) => boolean,
  width: number,
): [number, number] | undefined {
  for (let d = 0; d <= MAX_LABEL_DISTANCE; d++) {
    for (const x of [v.upperX + 2 + d, v.upperX - 1 - width - d]) {
      const y = rows.find(row => isFree(x, row))
      if (y !== undefined) return [x, y]
    }
  }
  return undefined
}

/** Write the label right of the piece at the left box, in the rows above the lane. Returns false without room. */
function placeBesideOwnLine(canvas: LineCanvas, lines: string[], width: number, lx: number, bottomY: number, laneY: number): boolean {
  for (let y0 = laneY - lines.length; y0 >= bottomY; y0--) {
    if (!canvas.areaFree(lx + 2, y0, width, lines.length, 1, [lx - 1])) continue
    canvas.writeLines(lx + 2, y0, lines)
    return true
  }
  return false
}
