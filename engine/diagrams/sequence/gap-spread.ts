// Spreading the width something needs over the gaps between lifelines.

/**
 * Raises the gaps between lifeline lo and lifeline hi so that together they
 * give at least `width` columns. Entry g is the gap between lifeline g and g + 1.
 */
export function spreadOverGaps(gaps: number[], lo: number, hi: number, width: number): void {
  const perGap = Math.ceil(width / (hi - lo))
  for (let g = lo; g < hi; g++) gaps[g] = Math.max(gaps[g]!, perGap)
}
