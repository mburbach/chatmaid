// ============================================================================
// Class diagram drawing
//
// Paints a laid-out class diagram onto a canvas: boxes first, then the
// relationship lines on top.
// ============================================================================

import type { Picture } from '../../core/picture.js'
import { LineCanvas } from '../../core/line-canvas.js'
import type { ClassDiagram } from './types.js'
import type { ClassLayout } from './layout.js'
import type { DrawContext } from './draw-context.js'
import { drawClassBoxes } from './draw-boxes.js'
import { drawRelations } from './draw-relations.js'

export function drawClassDiagram(diagram: ClassDiagram, layout: ClassLayout, useAscii: boolean): Picture {
  const canvas = new LineCanvas(layout.width, layout.height)
  const ctx: DrawContext = { diagram, layout, useAscii, canvas }
  drawClassBoxes(ctx)
  drawRelations(ctx)
  return canvas.toPicture()
}
