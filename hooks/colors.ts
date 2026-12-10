// Maps the renderer's roles to colors of the Claude Code theme. Theme colors
// adapt to light and dark themes.

import type { Role } from './roles.js'

export type Style = { color?: string; dimColor?: boolean }

/** Light or dark, as far as the mod knows the theme's color values. */
export type Scheme = 'dark' | 'light'

/** Colors for blocks in sequence diagrams, alternating by color slot. */
export const BLOCK_COLORS = ['suggestion', 'warning', 'merged', 'success'] as const

/** Colors for data series in xycharts, in the order of the series. */
export const SERIES_COLORS = ['suggestion', 'success', 'warning', 'merged', 'error'] as const

// Dividers (else, and) should have the color of their block at a weaker
// level. Claude Code draws dimColor in grey, and the mod only knows the
// theme's name, not its color values. So these are the values of the
// built-in themes, mixed with the background. The dark theme was checked
// against a screenshot. The light text colors come from the Claude Code
// 2.1.317 binary, the white background is assumed (both 2026-11-03).
const THEME_RGB: Record<Scheme, { background: Rgb; block: readonly Rgb[] }> = {
  dark: {
    background: [28, 28, 31],
    block: [
      [177, 185, 249], // suggestion
      [255, 193, 7], // warning
      [175, 135, 255], // merged
      [78, 186, 101], // success
    ],
  },
  light: {
    background: [255, 255, 255],
    block: [
      [87, 105, 247], // suggestion
      [150, 108, 30], // warning
      [135, 0, 255], // merged
      [44, 122, 57], // success
    ],
  },
}

type Rgb = readonly [number, number, number]

/**
 * Share of the block color at the weaker level; the rest is background.
 * On white it takes more block color for dividers to be about as readable
 * as in the dark theme (contrast about 2.9:1 to 4.4:1).
 */
const DIVIDER_STRENGTH: Record<Scheme, number> = { dark: 0.55, light: 0.75 }

/** The divider color for a block's color slot as `#rrggbb`. */
export function dividerColor(slot: number, scheme: Scheme): string {
  const { background, block } = THEME_RGB[scheme]
  const strength = DIVIDER_STRENGTH[scheme]
  const color = block[slot % block.length]!
  const mix = color.map((c, i) => Math.round(c * strength + background[i]! * (1 - strength)))
  return `#${mix.map(c => c.toString(16).padStart(2, '0')).join('')}`
}

/**
 * Maps the theme name to light or dark. Only the built-in themes `dark` and
 * `light` have known color values. All others (custom, ANSI, colorblind,
 * auto) get no weaker level.
 */
export function schemeOf(theme: unknown): Scheme | undefined {
  return theme === 'dark' || theme === 'light' ? theme : undefined
}

/**
 * Borders and lines dimmed, labels normal, arrowheads highlighted, blocks in
 * color, their dividers in a weaker block color.
 */
export function styleFor(role: Role, scheme?: Scheme): Style {
  if (role.startsWith('block-')) {
    return { color: BLOCK_COLORS[slotOf(role) % BLOCK_COLORS.length] }
  }
  if (role.startsWith('divider-')) {
    const slot = slotOf(role)
    // Without known color values use the full block color: better equal than grey.
    return { color: scheme ? dividerColor(slot, scheme) : BLOCK_COLORS[slot % BLOCK_COLORS.length] }
  }
  if (role.startsWith('series-')) {
    return { color: SERIES_COLORS[slotOf(role) % SERIES_COLORS.length] }
  }
  switch (role) {
    case 'border':
    case 'line':
    case 'corner':
    case 'junction':
      return { dimColor: true }
    case 'arrow':
      return { color: 'claude' }
    default:
      return {}
  }
}

function slotOf(role: Role): number {
  return Number(role.slice(role.indexOf('-') + 1)) || 0
}
