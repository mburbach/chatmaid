// ============================================================================
// ASCII renderer — Pie
//
// Renders Mermaid pie charts as horizontal bars: one row per slice with its
// name, a bar scaled to the largest slice, the share and optionally the value.
// Each slice gets a color slot (role block-<n>).
// ============================================================================

import type { RenderConfig, DiagramType } from '../../core/types.js'
import type { Picture } from '../../core/picture.js'
import { sourceLines } from '../../core/source-lines.js'
import { parsePie } from './parser.js'
import { charsetFor } from './charset.js'
import { layoutPie } from './layout.js'
import { drawPie } from './draw.js'

function renderPie(text: string, config: RenderConfig): Picture {
  const pie = parsePie(sourceLines(text), message => config.onWarning?.(message))
  const rows = layoutPie(pie, charsetFor(config))
  if (rows.length === 0) return []
  return drawPie(pie.title, rows)
}

export const pieType = {
  kind: 'pie',
  name: 'Pie',
  header: /^pie\b/i,
  render: renderPie,
} as const satisfies DiagramType
