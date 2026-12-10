// ============================================================================
// Timeline types
//
// What the parser produces: the title, the sections and the time points in
// the order of the source. A time point knows the section it belongs to.
// ============================================================================

/** The form of the picture: along a horizontal axis or down a vertical one. */
export type Form = 'horizontal' | 'vertical'

export interface Period {
  /** The time point, e.g. "Okt 2026"; may hold line breaks. */
  time: string
  /** The events of the time point; each may hold line breaks. */
  events: string[]
  /** Index into Timeline.sections, undefined before the first section. */
  section: number | undefined
}

export interface Timeline {
  title: string | undefined
  /** Section names in source order. */
  sections: string[]
  periods: Period[]
  /** Set by `timeline LR` or `timeline TD`; undefined lets the size decide. */
  forcedForm: Form | undefined
}
