// ============================================================================
// ASCII renderer — subgraph drawing
//
// Ported from AlexanderGrooff/mermaid-ascii cmd/draw.go.
// Subgraph border rectangles and centered header labels.
// ============================================================================

import { gridToDrawingCoord } from './grid-coords.js'
import type { Canvas } from '../../core/types.js'
import type { AsciiGraph, AsciiSubgraph } from './graph-types.js'
import { mkCanvas, setRole } from '../../core/canvas.js'
import { fillRolesFromCanvas } from './roles.js'
import { inDrawingOrder, lineStart, longestLine, titleLines } from './frame-title-lines.js'
import { drawBorder, type BorderChars } from './draw-border.js'

const UNICODE_BORDER: BorderChars = { h: '─', v: '│', tl: '┌', tr: '┐', bl: '└', br: '┘' }
const ASCII_BORDER: BorderChars = { h: '-', v: '|', tl: '+', tr: '+', bl: '+', br: '+' }

/** Draw a subgraph border rectangle. */
export function drawSubgraphBox(sg: AsciiSubgraph, graph: AsciiGraph): Canvas {
  const width = sg.maxX - sg.minX
  const height = sg.maxY - sg.minY
  if (width <= 0 || height <= 0) return mkCanvas(0, 0)

  const canvas = mkCanvas(width, height)
  drawBorder(canvas, width, height, graph.config.useAscii ? ASCII_BORDER : UNICODE_BORDER)
  return canvas
}

/**
 * Write the title of a frame, left aligned: the first line into the top frame
 * line (`┌─ Title ───┐`), every further line into the row below it, under
 * the first character of the line before (see frame-title-lines.ts for BT and RL).
 * It stands on the first stretch of plain frame line that is long enough for
 * the longest line, so it never overwrites an edge crossing the frame. When no
 * stretch is long enough, the lines are shortened with "…" to fit the longest
 * one; with fewer than 2 free characters, or with no title text, it is left out.
 */
export function drawFrameTitle(graph: AsciiGraph, sg: AsciiSubgraph): void {
  const wanted = titleLines(sg)
  if (wanted.length === 0) return
  const runs = plainFrameRuns(graph, sg)
  const fitting = runs.find(run => run.length >= longestLine(wanted))
  const run = fitting ?? runs.reduce((best, r) => (r.length > best.length ? r : best), { start: 0, length: 0 })
  if (!fitting && run.length < 2) return
  const fit = (line: string) => (line.length <= run.length ? line : `${line.slice(0, run.length - 1)}…`)
  const [first, ...following] = inDrawingOrder(graph, wanted).map(fit)
  const startOf = (line: string) => lineStart(graph, run, line, wanted.length)
  writeFirstLine(graph, sg, startOf(first!), first!)
  following.forEach((line, i) => writeFollowingLine(graph, startOf(line), sg.minY + 1 + i, line))
}

/** The first title line, with a blank on each side, into the top frame line. */
function writeFirstLine(graph: AsciiGraph, sg: AsciiSubgraph, start: number, title: string): void {
  const text = ` ${title} `
  const letters = mkCanvas(start + text.length, 0)
  for (const [i, char] of [...text].entries()) {
    graph.canvas[start - 1 + i]![sg.minY] = char
    if (char !== ' ') letters[start - 1 + i]![0] = char
  }
  fillRolesFromCanvas(graph.roleCanvas, letters, { x: 0, y: sg.minY }, 'text')
  // Blanks between the words belong to the text as well, so the title is one run (see flipCanvasHorizontally)
  const inner = title.trim()
  for (let i = text.indexOf(inner); i < text.indexOf(inner) + inner.length; i++) {
    if (text[i] === ' ') setRole(graph.roleCanvas, start - 1 + i, sg.minY, 'text')
  }
}

/** A further title line into the row `y` inside the frame, starting at column `start`. */
function writeFollowingLine(graph: AsciiGraph, start: number, y: number, title: string): void {
  const letters = mkCanvas(start + title.length, 0)
  for (const [i, char] of [...title].entries()) {
    graph.canvas[start + i]![y] = char
    if (char !== ' ') letters[start + i]![0] = char
    else setRole(graph.roleCanvas, start + i, y, 'text')
  }
  fillRolesFromCanvas(graph.roleCanvas, letters, { x: 0, y }, 'text')
}

/**
 * The columns where an edge ends on the row `y`. An edge that ends on a frame
 * line leaves the line itself as it is, but the title must not cover the cell.
 */
function edgeEndColumns(graph: AsciiGraph, y: number): Set<number> {
  const ends = graph.edges.filter(edge => edge.path.length > 0).flatMap(edge => [edge.path[0]!, edge.path[edge.path.length - 1]!])
  return new Set(ends.map(cell => gridToDrawingCoord(graph, cell)).filter(at => at.y === y).map(at => at.x))
}

/**
 * Stretches of plain frame line (no edge crossing) on the top frame, in order.
 * `start` is the first column a title may use and `length` its room: one dash
 * is kept on each side of the title, and the one after the corner.
 */
function plainFrameRuns(graph: AsciiGraph, sg: AsciiSubgraph): Array<{ start: number; length: number }> {
  const dash = graph.config.useAscii ? ASCII_BORDER.h : UNICODE_BORDER.h
  const runs: Array<{ start: number; length: number }> = []
  const docked = edgeEndColumns(graph, sg.minY)
  let from: number | null = null
  for (let x = sg.minX + 1; x <= sg.maxX; x++) {
    const plain = x < sg.maxX && graph.canvas[x]?.[sg.minY] === dash && !docked.has(x)
    if (plain && from === null) from = x
    if (!plain && from !== null) {
      // Room for text: the run without its first and last dash, minus the two blanks around the title
      runs.push({ start: from + 1 + 1, length: x - from - 2 - 2 })
      from = null
    }
  }
  return runs
}

/** Sort subgraphs by nesting depth (shallowest first) for correct layered rendering. */
export function sortSubgraphsByDepth(subgraphs: AsciiSubgraph[]): AsciiSubgraph[] {
  function getDepth(sg: AsciiSubgraph): number {
    return sg.parent === null ? 0 : 1 + getDepth(sg.parent)
  }
  const sorted = [...subgraphs]
  sorted.sort((a, b) => getDepth(a) - getDepth(b))
  return sorted
}
