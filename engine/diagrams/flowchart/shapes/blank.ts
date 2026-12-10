// ============================================================================
// Blank shape renderer — a node that is not drawn
//
// A composite state without content has no member that gives its frame a size.
// The parser puts one blank node into it: the frame is laid out around the
// node, which takes the least room a node can take and draws nothing.
// ============================================================================

import type { DrawingCoord } from '../../../core/types.js'
import type { ShapeRenderer, ShapeDimensions } from './types.js'

export const blankRenderer: ShapeRenderer = {
  getDimensions(): ShapeDimensions {
    return {
      width: 1,
      height: 0,
      labelArea: { x: 0, y: 0, width: 0, height: 0 },
      gridColumns: [0, 1, 0],
      gridRows: [0, 0, 0],
    }
  },

  getAttachmentPoint(_dir, _dimensions, baseCoord: DrawingCoord): DrawingCoord {
    return baseCoord
  },
}
