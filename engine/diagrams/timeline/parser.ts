// ============================================================================
// Timeline parser
//
// Parses Mermaid timeline syntax into a typed Timeline.
//
//   timeline [LR | TD]
//   title Text
//   section Name
//   Time point : Event : Event       — events are optional
//                : Event             — more events for the last time point
// ============================================================================

import type { Form, Period, Timeline } from './types.js'
import { runHandlers, type LineHandler } from '../../core/line-handlers.js'
import { markdownStringLabel } from '../../core/markdown-label.js'
import { clip } from '../../core/clip.js'

type Warn = ((message: string) => void) | undefined

interface ParseState {
  timeline: Timeline
  warn: Warn
}

/** Parse a Mermaid timeline from preprocessed lines (trimmed, no comments). */
export function parseTimeline(lines: string[], warn?: Warn): Timeline {
  const timeline: Timeline = { title: undefined, sections: [], periods: [], forcedForm: undefined }
  const state: ParseState = { timeline, warn }
  const [header = '', ...body] = lines
  readHeader(header, timeline)
  for (const line of body) {
    if (!runHandlers(LINE_HANDLERS, line, state)) warn?.(`Line not understood, left out: "${clip(line)}"`)
  }
  return timeline
}

/** Order matters: the first handler that recognises the line wins. */
const LINE_HANDLERS: LineHandler<ParseState>[] = [
  handleTitle,
  handleSection,
  handleMissingText,
  handleContinuation,
  handlePeriod,
]

const FORM_OF_DIRECTION: Record<string, Form> = {
  LR: 'horizontal',
  RL: 'horizontal',
  TD: 'vertical',
  TB: 'vertical',
  BT: 'vertical',
}

/** `timeline [LR | TD]`, the first line. */
function readHeader(line: string, timeline: Timeline): void {
  const direction = line.match(/^timeline\b\s*(\w*)/i)?.[1] ?? ''
  timeline.forcedForm = FORM_OF_DIRECTION[direction.toUpperCase()]
}

/** `title Text` */
function handleTitle(line: string, { timeline }: ParseState): boolean {
  const match = line.match(/^title\s+(.+)$/i)
  if (!match) return false
  timeline.title = label(match[1]!)
  return true
}

/** `section Name` */
function handleSection(line: string, { timeline }: ParseState): boolean {
  const match = line.match(/^section\s+(.+)$/i)
  if (!match) return false
  // A section name stands in one line of a bracket or header.
  timeline.sections.push(label(match[1]!).replace(/\s*\n\s*/g, ' '))
  return true
}

/** `title` or `section` with nothing after it is no time point. */
function handleMissingText(line: string, { warn }: ParseState): boolean {
  if (!/^(title|section)$/i.test(line)) return false
  warn?.(`"${clip(line)}" without text, left out`)
  return true
}

/** `: Event : Event` adds events to the last time point. */
function handleContinuation(line: string, { timeline, warn }: ParseState): boolean {
  if (!line.startsWith(':')) return false
  const last = timeline.periods.at(-1)
  if (last) last.events.push(...eventsOf(line.slice(1)))
  else warn?.(`Events without a time point, left out: "${clip(line)}"`)
  return true
}

/** `Time point : Event : Event` */
function handlePeriod(line: string, { timeline }: ParseState): boolean {
  const [time = '', ...events] = line.split(':')
  const period: Period = {
    time: label(time),
    events: eventsOf(events.join(':')),
    section: timeline.sections.length > 0 ? timeline.sections.length - 1 : undefined,
  }
  timeline.periods.push(period)
  return true
}

/** The non-empty events of a text where `:` separates them. */
function eventsOf(text: string): string[] {
  return text.split(':').map(label).filter(event => event !== '')
}

/** Text of a title, section, time point or event: <br> becomes a line break. */
function label(raw: string): string {
  return markdownStringLabel(raw.trim()).trim()
}
