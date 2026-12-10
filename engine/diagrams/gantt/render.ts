// ============================================================================
// ASCII renderer — Gantt
//
// Renders Mermaid gantt diagrams: the tasks as rows with their names on the
// left, a time axis on top and a bar for the days of each task. Sections get
// a color slot (role block-<n>), critical tasks stand out.
// ============================================================================

import type { RenderConfig, DiagramType } from '../../core/types.js'
import type { Picture } from '../../core/picture.js'
import { sourceLines } from '../../core/source-lines.js'
import { parseGantt } from './parser.js'
import { charsetFor } from './charset.js'
import { layoutGantt } from './layout.js'
import { drawGantt } from './draw.js'

function renderGantt(text: string, config: RenderConfig): Picture {
  const gantt = parseGantt(sourceLines(text), message => config.onWarning?.(message))
  if (gantt.tasks.length === 0) return []
  return drawGantt(gantt, layoutGantt(gantt), charsetFor(config))
}

export const ganttType = {
  kind: 'gantt',
  name: 'Gantt',
  header: /^gantt\b/i,
  render: renderGantt,
} as const satisfies DiagramType
