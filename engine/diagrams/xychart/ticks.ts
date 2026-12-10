// ============================================================================
// XY chart value ticks
//
// Which values get a tick on the value axis, and how they are written.
// ============================================================================

/** Upper bound for the number of ticks, a guard against runaway loops. */
const MAX_TICKS = 50

/** Nice tick spacing for a numeric range: about six ticks across it. */
export function tickInterval(min: number, max: number): number {
  const rawInterval = (max - min) / 6
  const magnitude = Math.pow(10, Math.floor(Math.log10(rawInterval)))
  const residual = rawInterval / magnitude
  if (residual <= 1.5) return magnitude
  if (residual <= 3) return 2 * magnitude
  if (residual <= 7) return 5 * magnitude
  return 10 * magnitude
}

/** Generate nice tick values for a numeric range, together with their spacing. */
export function niceTickValues(min: number, max: number): { interval: number; ticks: number[] } {
  if (!Number.isFinite(min) || !Number.isFinite(max)) return { interval: 0, ticks: [] }
  if (max <= min) return { interval: 0, ticks: [min] }

  const interval = tickInterval(min, max)
  const decimals = decimalPlaces(interval)
  // The small tolerance keeps a tick that sits on min despite rounding errors.
  const firstIndex = Math.ceil(min / interval - 1e-9)
  const limit = max + interval * 0.001
  const ticks: number[] = []
  for (let i = 0; i < MAX_TICKS; i++) {
    const value = roundTo((firstIndex + i) * interval, decimals)
    if (value > limit) break
    if (value !== ticks.at(-1)) ticks.push(value)
  }
  return { interval, ticks }
}

/** A flat range (min equal to max) gets room around its value, so it has ticks. */
export function padFlatRange(range: { min: number; max: number }): { min: number; max: number } {
  if (range.max !== range.min) return range
  const pad = Math.abs(range.min) * 0.1 || 0.1
  return { min: range.min - pad, max: range.max + pad }
}

/** Writes a tick value with as many decimals as its tick spacing needs. */
export function formatTickValue(v: number, interval: number): string {
  const text = v.toFixed(decimalPlaces(interval))
  const trimmed = text.includes('.') ? text.replace(/0+$/, '').replace(/\.$/, '') : text
  return trimmed === '-0' ? '0' : trimmed
}

/** Digits after the decimal point needed to tell neighbouring ticks apart. */
function decimalPlaces(interval: number): number {
  if (!(interval > 0)) return 0
  return Math.min(20, Math.max(0, -Math.floor(Math.log10(interval))))
}

function roundTo(v: number, decimals: number): number {
  return Number(v.toFixed(decimals))
}
