// ============================================================================
// ASCII renderer — Timeline
//
// Renders Mermaid timeline diagrams: time points on an axis with their events
// hanging below (horizontal) or beside it (vertical). Sections get a color
// slot (role block-<n>). form.ts decides between the two forms, the
// horizontal-* and vertical-* files hold what differs.
// ============================================================================

import type { RenderConfig, DiagramType } from '../../core/types.js'
import type { Picture } from '../../core/picture.js'
import { sourceLines } from '../../core/source-lines.js'
import { parseTimeline } from './parser.js'
import { charsetFor } from './charset.js'
import { textLines } from './text-lines.js'
import { chooseForm } from './form.js'
import { layoutHorizontal } from './horizontal-layout.js'
import { layoutVertical } from './vertical-layout.js'
import { drawHorizontal } from './draw-horizontal.js'
import { drawVertical } from './draw-vertical.js'

function renderTimeline(text: string, config: RenderConfig): Picture {
  const timeline = parseTimeline(sourceLines(text), config.onWarning)
  if (timeline.periods.length === 0) return []
  const charset = charsetFor(config)
  const titleLines = timeline.title ? textLines(timeline.title) : []

  const horizontal = layoutHorizontal(timeline, titleLines)
  if (chooseForm(timeline, horizontal.width) === 'horizontal') return drawHorizontal(timeline, horizontal, charset)
  return drawVertical(timeline, layoutVertical(timeline, titleLines), charset)
}

export const timelineType = {
  kind: 'timeline',
  name: 'timeline',
  header: /^timeline\b/i,
  render: renderTimeline,
} as const satisfies DiagramType
