// Checks for timelines.

import { hintAt } from './common.js'
import type { SyntaxCheck, SyntaxHint } from './hint.js'

export const checkTimeline: SyntaxCheck = lines => {
  const hints: SyntaxHint[] = []
  let seenTimePoint = false
  for (const src of lines) {
    const line = src.text.trim()
    if (line.startsWith(':')) {
      if (!seenTimePoint) hints.push(hintAt(src, 'Events without a time point before them.'))
    } else if (!/^(title|section)\b/i.test(line)) {
      seenTimePoint = true
    }
  }
  return hints
}
