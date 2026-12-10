// ============================================================================
// ASCII renderer — XY Chart
//
// Renders xychart-beta diagrams to ASCII/Unicode text art.
// Uses the parsed XYChart type directly (not PositionedXYChart) since
// pixel coordinates don't map to character grids.
//
// Bar charts: █ (Unicode) or # (ASCII) block characters.
// Line charts: continuous staircase routing with rounded corners (╭╮╰╯│─).
//
// Multi-series support: the cells of each series get the role series-<index>.
// Vertical and horizontal charts share all steps; orientation.ts holds what
// differs, layout.ts the sizes, draw-*.ts and legend.ts the drawing.
// ============================================================================

import { parseXYChart } from './parser.js'
import type { RenderConfig, DiagramType } from '../../core/types.js'
import { sourceLines } from '../../core/source-lines.js'
import type { Picture } from '../../core/picture.js'
import { charsetFor } from './charset.js'
import { verticalOrientation, horizontalOrientation } from './orientation.js'
import { computeLayout } from './layout.js'
import { createContext } from './draw-context.js'
import { drawTitle, drawLeftAxis, drawBottomAxis, drawBottomTitle, drawLeftTitle, drawGrid } from './draw-axes.js'
import { drawLegend } from './legend.js'
import { drawBars } from './draw-bars.js'
import { drawLines } from './draw-lines.js'

function renderXYChartAscii(text: string, config: RenderConfig): Picture {
  const lines = sourceLines(text)
  const chart = parseXYChart(lines)
  const orientation = chart.horizontal ? horizontalOrientation : verticalOrientation
  const charset = charsetFor(config)
  const layout = computeLayout(chart, orientation, charset)
  if (!layout) return []

  const ctx = createContext(chart, orientation, charset, layout)
  // Later steps overwrite earlier ones, so the order matters.
  drawTitle(ctx)
  drawLegend(ctx)
  drawLeftAxis(ctx)
  drawBottomAxis(ctx)
  drawBottomTitle(ctx)
  drawLeftTitle(ctx)
  drawGrid(ctx)
  drawBars(ctx)
  drawLines(ctx)
  return ctx.canvas.toPicture()
}

export const xychartType = {
  kind: 'xychart',
  name: 'xychart-beta',
  header: /^xychart(-beta)?\b/i,
  render: renderXYChartAscii,
} as const satisfies DiagramType
