// ============================================================================
// ASCII renderer — room for the slots of edges that skip ranks
//
// A slot (see grid-layers.ts) takes one stride on its rank like a box, but in
// the drawing it is only a thin lane for the line.
// ============================================================================

import type { AsciiGraph, GridCoord } from './graph-types.js'
import type { SizeRequests } from './grid-size-requests.js'
import { sizeFineColumns, sizeFineRows } from './grid-sizes.js'

/**
 * Give a slot its room across the flow: a narrow lane in the middle and a
 * little space before it, so the line keeps away from the box beside it.
 * Only the axis across the flow counts: along it the slot is not shifted with
 * the tracks (see grid-tracks.ts), so its position there is not reliable.
 */
export function requestSlotSize(graph: AsciiGraph, requests: SizeRequests, corner: GridCoord): void {
  const lane = 1
  if (graph.config.graphDirection === 'LR') {
    sizeFineRows(graph, requests, corner, 'slot')
    requests.request('y', corner.y + graph.block.middle, lane, 'slot')
    const gap = graph.frames.gapBefore('y', corner.y)
    if (gap >= 0) requests.request('y', gap, Math.floor(graph.config.paddingY / 2), 'slot')
  } else {
    sizeFineColumns(graph, requests, corner, 'slot')
    requests.request('x', corner.x + graph.block.middle, lane, 'slot')
    const gap = graph.frames.gapBefore('x', corner.x)
    if (gap >= 0) requests.request('x', gap, Math.floor(graph.config.paddingX / 2), 'slot')
  }
}
