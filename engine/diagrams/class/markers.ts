// ============================================================================
// Class diagram relationship markers
//
// Which end of a relationship line carries a marker, whether the line is
// dashed, and which character the marker is for a given line direction.
// ============================================================================

import type { ClassRelationship, RelationshipType } from './types.js'

/** A marker of a relationship line: its shape and the end of the line it sits at. */
export interface MarkerEnd {
  type: RelationshipType
  at: 'from' | 'to'
}

export interface RelMarker {
  /** The markers of the line, one or two */
  ends: MarkerEnd[]
  /** Whether the line is dashed */
  dashed: boolean
}

/**
 * Build the marker metadata for a relationship.
 * The actual marker character will be determined at placement time based on line direction.
 */
export function getRelMarker(rel: ClassRelationship): RelMarker {
  const ends: MarkerEnd[] = [{ type: rel.type, at: rel.markerAt }]
  if (rel.farType) ends.push({ type: rel.farType, at: rel.markerAt === 'from' ? 'to' : 'from' })
  return { ends, dashed: rel.dashed }
}

type Tip = 'up' | 'down' | 'left' | 'right'

const OPPOSITE: Record<Tip, Tip> = { up: 'down', down: 'up', left: 'right', right: 'left' }

/**
 * The marker shape whose tip points the given way, towards the box it belongs to.
 * Triangles of getMarkerShape are named by the direction of the line, which for
 * vertical lines is the opposite of the tip.
 */
export function getTipShape(type: RelationshipType, useAscii: boolean, tip: Tip): string {
  const isTriangle = type === 'inheritance' || type === 'realization'
  const isVertical = tip === 'up' || tip === 'down'
  return getMarkerShape(type, useAscii, isTriangle && isVertical ? OPPOSITE[tip] : tip)
}

/**
 * Get the UML marker shape character for a relationship type.
 * For directional arrows (association/dependency), the direction parameter
 * specifies which way the arrow should point.
 */
export function getMarkerShape(
  type: RelationshipType,
  useAscii: boolean,
  direction?: 'up' | 'down' | 'left' | 'right'
): string {
  switch (type) {
    case 'inheritance':
    case 'realization':
      // Hollow triangle - rotate based on line direction
      // Triangle points TOWARD the parent class
      if (direction === 'down') {
        // Line goes down (parent above, child below) - triangle points UP
        return useAscii ? '^' : '△'
      } else if (direction === 'up') {
        // Line goes up (parent below, child above) - triangle points DOWN
        return useAscii ? 'v' : '▽'
      } else if (direction === 'left') {
        // Line goes left - triangle points LEFT
        return useAscii ? '<' : '◁'
      } else {
        // Default: line goes right - triangle points RIGHT
        return useAscii ? '>' : '▷'
      }
    case 'composition':
      // Filled diamond - omnidirectional shape
      return useAscii ? '*' : '◆'
    case 'aggregation':
      // Hollow diamond - omnidirectional shape
      return useAscii ? 'o' : '◇'
    case 'association':
    case 'dependency':
      // Directional arrow - rotate based on line direction
      if (direction === 'down') {
        return useAscii ? 'v' : '▼'
      } else if (direction === 'up') {
        return useAscii ? '^' : '▲'
      } else if (direction === 'left') {
        return useAscii ? '<' : '◀'
      } else {
        // Default to right (or when direction not specified)
        return useAscii ? '>' : '▶'
      }
  }
}
