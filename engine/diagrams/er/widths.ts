// ============================================================================
// ER diagrams — box widths for labels
//
// A vertical relationship puts its label right of its own line, one space
// away. Where several lines leave one box side next to each other, the box
// must be wide enough that the label fits between its line and the next one.
// Boxes without such a problem keep the width their text gives them.
//
// The widths change the x of all boxes and with it the detour columns and the
// order of the attachment points, so the layout is planned again until no box
// needs to grow any more.
// ============================================================================

import type { ErDiagram, ErRelationship } from './types.js'
import { type ErLayout, type PlacedLayout, placeInRows, placeRowsVertically } from './layout.js'
import { attachmentOffsets, idOfSide, offsetsFit, roomsOfSide } from './attachments.js'
import { planRoutes, type Routes } from './routes.js'

/** Passes of planning at most; the widths settle after a few. */
const MAX_PASSES = 12

export interface PlannedLayout {
  layout: PlacedLayout
  routes: Routes
}

/** Rows, x, routes and y of the boxes, with boxes widened for their labels. */
export function planWithLabelRoom(diagram: ErDiagram): PlannedLayout {
  const minWidths = new Map<string, number>()
  const shortfalls = new Map<string, number>()
  for (let pass = 0; ; pass++) {
    const inRows = placeInRows(diagram, minWidths)
    const routes = planRoutes(inRows)
    // The widths of the last pass stay as they are: the layout always fits them.
    if (pass >= MAX_PASSES || !widenBoxes(inRows, routes, minWidths, shortfalls)) {
      return { layout: placeRowsVertically(inRows, routes.gapLanes), routes }
    }
  }
}

/** Raise `minWidths` for boxes whose labels do not fit. Returns true if one grew. */
function widenBoxes(layout: ErLayout, routes: Routes, minWidths: Map<string, number>, shortfalls: Map<string, number>): boolean {
  let grown = false
  for (const [key, rels] of routes.sides) {
    if (!key.endsWith(':bottom')) continue
    const p = layout.placed.get(idOfSide(key))!
    const needed = widthNeeded(layout, routes, key, rels, shortfalls)
    if (needed > p.width) {
      minWidths.set(p.entity.id, needed)
      grown = true
    }
  }
  return grown
}

/**
 * Width a box side needs: the one that spreads its attachment points with
 * room for each label. If stubs moved aside to avoid merging and took that
 * room, one column more than now, but only as long as each column brings
 * the stubs closer to their room. Otherwise the width is not the cause and
 * the label looks for a free spot elsewhere.
 */
function widthNeeded(layout: ErLayout, routes: Routes, key: string, rels: ErRelationship[], shortfalls: Map<string, number>): number {
  const p = layout.placed.get(idOfSide(key))!
  const rooms = roomsOfSide(layout, key, rels)
  const spread = widthForLabels(rooms, p.width)
  if (spread > p.width) return spread
  const actual = rels.map(rel => routes.attachX(p, 'bottom', rel) - p.x)
  const shortfall = roomShortfall(actual, rooms)
  const before = shortfalls.get(key) ?? Infinity
  shortfalls.set(key, shortfall)
  return shortfall > 0 && shortfall < before ? p.width + 1 : p.width
}

/** Columns the attachment points lack in total to give each label its room. */
function roomShortfall(offsets: number[], rooms: number[]): number {
  return offsets.reduce((sum, x, i) => (i === offsets.length - 1 ? sum : sum + Math.max(0, rooms[i]! - (offsets[i + 1]! - x))), 0)
}

/** The smallest width from `width` on at which the attachment points leave each label its room. */
function widthForLabels(rooms: number[], width: number): number {
  let w = width
  while (!offsetsFit(attachmentOffsets(w, rooms), rooms, w)) w++
  return w
}
