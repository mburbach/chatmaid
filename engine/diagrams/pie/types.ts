// ============================================================================
// Pie types
//
// What the parser produces: the slices in the order of the source, the title
// and whether the raw values are shown.
// ============================================================================

export interface Slice {
  label: string
  value: number
  /** The number as written in the source, shown with `showData`. */
  written: string
}

export interface Pie {
  title: string | undefined
  showData: boolean
  slices: Slice[]
}
