// ============================================================================
// ASCII renderer — role tracking for colored output
//
// Ported from AlexanderGrooff/mermaid-ascii cmd/draw.go (roles are an addition
// of this port). After a layer is drawn, every non-space character in it
// gets a role (border, line, text, ...) in the role canvas.
// ============================================================================

import type { Canvas, DrawingCoord, RoleCanvas } from '../../core/types.js'
import type { Role } from '../../core/picture.js'
import { setRole } from '../../core/canvas.js'
import { isOutlineCell, type BoxOutline } from './shapes/outline.js'

/** Call `visit` for every non-space character of `canvas`, with its position shifted by `offset`. */
function forEachDrawnChar(
  canvas: Canvas,
  offset: DrawingCoord,
  visit: (char: string, x: number, y: number) => void,
): void {
  for (let x = 0; x < canvas.length; x++) {
    for (let y = 0; y < (canvas[0]?.length ?? 0); y++) {
      const char = canvas[x]?.[y]
      if (char && char !== ' ') {
        const rx = x + offset.x
        const ry = y + offset.y
        if (rx >= 0 && ry >= 0) visit(char, rx, ry)
      }
    }
  }
}

/**
 * Fill roles for all non-space characters in a canvas region.
 * Used after drawing a layer to record what role those characters have.
 */
export function fillRolesFromCanvas(
  roleCanvas: RoleCanvas,
  canvas: Canvas,
  offset: DrawingCoord,
  role: Role,
): void {
  // setRole auto-expands the role canvas if needed
  forEachDrawnChar(canvas, offset, (_char, x, y) => setRole(roleCanvas, x, y, role))
}

/** Fill roles for multiple canvases with the same role. */
export function fillRolesFromCanvases(
  roleCanvas: RoleCanvas,
  canvases: Canvas[],
  offset: DrawingCoord,
  role: Role,
): void {
  for (const canvas of canvases) {
    fillRolesFromCanvas(roleCanvas, canvas, offset, role)
  }
}

/** The role of a character of a node box: border characters are 'border', all else is text. fillRolesForNodeBox sets it for a whole box. */
export function nodeBoxRole(char: string): Role {
  return /^[┌┐└┘├┤┬┴┼│─╭╮╰╯+\-|.':]$/.test(char) ? 'border' : 'text'
}

/** The role of the character at (x, y) of a node box: what the outline draws is border (the slanted walls and tips too), the rest by its character. */
export function boxCellRole(char: string, outline: BoxOutline, x: number, y: number): Role {
  return isOutlineCell(outline, x, y) ? 'border' : nodeBoxRole(char)
}

/**
 * Special handling for node boxes: border chars get 'border' role, text gets 'text' role.
 * Detects text by checking if character is alphanumeric or common punctuation (see nodeBoxRole).
 */
export function fillRolesForNodeBox(
  roleCanvas: RoleCanvas,
  canvas: Canvas,
  offset: DrawingCoord,
  outline: BoxOutline,
): void {
  forEachDrawnChar(canvas, offset, (char, x, y) => setRole(roleCanvas, x, y, boxCellRole(char, outline, x - offset.x, y - offset.y)))
}
