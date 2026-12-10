// ============================================================================
// ASCII renderer — rectangle borders
//
// Ported from AlexanderGrooff/mermaid-ascii cmd/draw.go.
// The border of a node box and of a subgraph is the same rectangle with a
// different character set.
// ============================================================================

import type { Canvas } from '../../core/types.js'

/** The six characters a rectangle border is made of. */
export interface BorderChars {
  h: string
  v: string
  tl: string
  tr: string
  bl: string
  br: string
}

/** Draw a rectangle border from (0, 0) to (width, height) onto `canvas`. */
export function drawBorder(canvas: Canvas, width: number, height: number, chars: BorderChars): void {
  for (let x = 1; x < width; x++) canvas[x]![0] = chars.h
  for (let x = 1; x < width; x++) canvas[x]![height] = chars.h
  for (let y = 1; y < height; y++) canvas[0]![y] = chars.v
  for (let y = 1; y < height; y++) canvas[width]![y] = chars.v
  canvas[0]![0] = chars.tl
  canvas[width]![0] = chars.tr
  canvas[0]![height] = chars.bl
  canvas[width]![height] = chars.br
}
