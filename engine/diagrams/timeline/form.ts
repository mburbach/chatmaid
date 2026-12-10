// ============================================================================
// Timeline form
//
// A timeline is drawn along a horizontal axis as long as that fits. It turns
// vertical when the horizontal picture would be too wide or a line of text is
// too long to stand under a dot. `timeline LR` or `TD` decides by itself.
// ============================================================================

import type { Form, Timeline } from './types.js'
import { textLines, widest } from './text-lines.js'

/** The widest horizontal picture, in cells. */
export const MAX_HORIZONTAL_WIDTH = 100
/** The longest line of a time point or an event for the horizontal form. */
export const MAX_HORIZONTAL_TEXT_WIDTH = 20

/** The form of a timeline whose horizontal picture is `horizontalWidth` cells wide. */
export function chooseForm(timeline: Timeline, horizontalWidth: number): Form {
  if (timeline.forcedForm) return timeline.forcedForm
  const texts = timeline.periods.flatMap(period => [period.time, ...period.events])
  const longest = widest(texts.flatMap(textLines))
  const tooWide = horizontalWidth > MAX_HORIZONTAL_WIDTH || longest > MAX_HORIZONTAL_TEXT_WIDTH
  return tooWide ? 'vertical' : 'horizontal'
}
