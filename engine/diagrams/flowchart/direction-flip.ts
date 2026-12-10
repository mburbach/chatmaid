// RL is laid out and drawn as LR, BT as TD. The finished canvas is then
// flipped (see flipCanvasHorizontally, flipCanvasVertically). A node box must
// not be flipped with it: the shape of a node never depends on the direction
// ([/x\] stays narrow at the top, the flag keeps its notch on the left). So the
// box is moved to its mirrored place but drawn in its true form. Cells where an
// edge docks (junctions, arrowheads) keep their flipped form. While the graph
// is drawn the boxes are mirrored (see mirrorOutline), so the lines of the
// edges meet the walls the box has after the flip.
// In BT only the outline is put back: the lines of the text were reversed
// beforehand (see bt-label-order.ts) and the flip has put them right.

import type { Canvas, DrawingCoord } from '../../core/types.js'
import { flipCanvasHorizontally, flipCanvasVertically, setRole } from '../../core/canvas.js'
import type { AsciiGraph, AsciiNode } from './graph-types.js'
import { drawTrueBox, trueOutline } from './draw-nodes.js'
import { boxCellRole } from './roles.js'
import { isOutlineCell, type BoxOutline, type MirrorAxis } from './shapes/outline.js'
import { isBarState, isCompactState } from './compact-state.js'
import { unflipPseudoStates } from './pseudo-states.js'

/** The boxes of the pseudo-states are redrawn after the edges (see pseudo-states.ts) and put right after the flip by their own code; a bar is drawn by the edges' own cells (see fork-bars.ts) and is symmetric. */
function keepsTrueDrawing(node: AsciiNode): boolean {
  return node.drawing !== null && node.drawingCoord !== null && !isCompactState(node) && !isBarState(node)
}

/** What a box draws itself, and so what is blanked before it is put back: in BT the text stays as the flip left it. */
function ownRoles(axis: MirrorAxis): string[] {
  return axis === 'x' ? ['border', 'text'] : ['border']
}

/** Blank the cells in the area that the box drew itself, at its mirrored place. */
function clearOwnCells(graph: AsciiGraph, box: Canvas, at: DrawingCoord, axis: MirrorAxis): void {
  for (let x = at.x; x < at.x + box.length; x++) {
    for (let y = at.y; y < at.y + box[0]!.length; y++) {
      const role = graph.roleCanvas[x]?.[y]
      if (!role || !ownRoles(axis).includes(role)) continue
      graph.canvas[x]![y] = ' '
      graph.roleCanvas[x]![y] = null
    }
  }
}

/** Draw the characters of the box on every blank cell of the area; what an edge drew there stays. */
function drawBoxOnBlanks(graph: AsciiGraph, box: Canvas, at: DrawingCoord, outline: BoxOutline, axis: MirrorAxis): void {
  box.forEach((col, bx) => col.forEach((char, by) => {
    if (char === ' ' || graph.canvas[at.x + bx]![at.y + by] !== ' ') return
    if (axis === 'y' && !isOutlineCell(outline, bx, by)) return
    graph.canvas[at.x + bx]![at.y + by] = char
    setRole(graph.roleCanvas, at.x + bx, at.y + by, boxCellRole(char, outline, bx, by))
  }))
}

/** The place of the box after the flip; `size` is the size of the canvas along the axis. */
function mirroredPlace(node: AsciiNode, box: Canvas, size: number, axis: MirrorAxis): DrawingCoord {
  const { x, y } = node.drawingCoord!
  return axis === 'x' ? { x: size - x - box.length, y } : { x, y: size - y - box[0]!.length }
}

/** Put the true drawing of every node back at its mirrored place. */
function restoreBoxes(graph: AsciiGraph, size: number, axis: MirrorAxis): void {
  for (const node of graph.nodes.filter(keepsTrueDrawing)) {
    const box = drawTrueBox(node, graph)
    const at = mirroredPlace(node, box, size, axis)
    clearOwnCells(graph, box, at, axis)
    drawBoxOnBlanks(graph, box, at, trueOutline(graph, node), axis)
  }
}

/** Turn the LR drawing of the graph into RL: mirror it, keep the boxes as they were drawn. */
export function flipForRightToLeft(graph: AsciiGraph): void {
  const canvasWidth = graph.canvas.length
  flipCanvasHorizontally(graph.canvas, graph.roleCanvas)
  restoreBoxes(graph, canvasWidth, 'x')
}

/** Turn the TD drawing of the graph into BT: mirror it, keep the outlines of the boxes as they were drawn. */
export function flipForBottomToTop(graph: AsciiGraph): void {
  const canvasHeight = graph.canvas[0]?.length ?? 0
  flipCanvasVertically(graph.canvas, graph.roleCanvas)
  restoreBoxes(graph, canvasHeight, 'y')
  unflipPseudoStates(graph, canvasHeight)
}
