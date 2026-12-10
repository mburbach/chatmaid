// ============================================================================
// Hexagon shape renderer — a point on each side, drawn from its outline
// ============================================================================

import { outlinedRenderer } from './outlined.js'

/** Hexagon shape renderer: sized by outlinedDimensions, drawn from its outline (see outline.ts). */
export const hexagonRenderer = outlinedRenderer('hexagon')
