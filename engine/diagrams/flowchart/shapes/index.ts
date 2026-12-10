// ============================================================================
// Shape registry — pluggable ASCII shape renderers
// ============================================================================

import type { DrawingCoord } from '../../../core/types.js'
import type { AsciiGraph, AsciiNode, AsciiNodeShape, Direction } from '../graph-types.js'
import type { ShapeRenderer, ShapeDimensions, ShapeRenderOptions, ShapeRegistry } from './types.js'
import { boxOutline, mirrorOutline, slantOf, type BoxOutline } from './outline.js'
import { isBarState } from '../compact-state.js'

// Import all shape renderers
import { rectangleRenderer } from './rectangle.js'
import { diamondRenderer } from './diamond.js'
import { circleRenderer } from './circle.js'
import { stateStartRenderer, stateEndRenderer, stateChoiceRenderer, stateBarRenderer, barDimensions } from './state.js'
import { blankRenderer } from './blank.js'
import { roundedRenderer } from './rounded.js'
import { stadiumRenderer } from './stadium.js'
import { hexagonRenderer } from './hexagon.js'
import {
  subroutineRenderer,
  doublecircleRenderer,
  cylinderRenderer,
  asymmetricRenderer,
  trapezoidRenderer,
  trapezoidAltRenderer,
  parallelogramRenderer,
  parallelogramAltRenderer,
} from './special.js'

// Re-export types
export type { ShapeRenderer, ShapeDimensions, ShapeRenderOptions, ShapeRegistry }

/**
 * Global shape registry — maps shape types to their renderers.
 * Rectangle is the default fallback for unregistered shapes.
 */
const shapeRegistry: ShapeRegistry = new Map<AsciiNodeShape, ShapeRenderer>([
  // Core shapes
  ['rectangle', rectangleRenderer],
  ['rounded', roundedRenderer],
  ['diamond', diamondRenderer],
  ['stadium', stadiumRenderer],
  ['circle', circleRenderer],

  // Batch 1 additions
  ['subroutine', subroutineRenderer],
  ['doublecircle', doublecircleRenderer],
  ['hexagon', hexagonRenderer],

  // Batch 2 additions
  ['cylinder', cylinderRenderer],
  ['asymmetric', asymmetricRenderer],
  ['trapezoid', trapezoidRenderer],
  ['trapezoid-alt', trapezoidAltRenderer],
  ['parallelogram', parallelogramRenderer],
  ['parallelogram-alt', parallelogramAltRenderer],

  // State diagram pseudo-states
  ['state-start', stateStartRenderer],
  ['state-end', stateEndRenderer],
  ['state-choice', stateChoiceRenderer],
  ['state-fork', stateBarRenderer],
  ['state-join', stateBarRenderer],
  ['blank', blankRenderer],
  ['frame-hook', blankRenderer],
])

/**
 * Get the renderer for a shape type, falling back to rectangle.
 */
function getShapeRenderer(shape: AsciiNodeShape): ShapeRenderer {
  return shapeRegistry.get(shape) ?? rectangleRenderer
}

/**
 * Get dimensions for a shape given a label.
 * Used during layout to determine node size.
 */
export function getShapeDimensions(
  shape: AsciiNodeShape,
  label: string,
  options: ShapeRenderOptions
): ShapeDimensions {
  const renderer = getShapeRenderer(shape)
  return renderer.getDimensions(label, options)
}

/**
 * The dimensions of a node's box as the layout measures it: its shape on the
 * graph's config.
 */
export function boxShape(graph: AsciiGraph, node: AsciiNode): ShapeDimensions {
  if (isBarState(node)) return barDimensions(graph.config.graphDirection)
  return getShapeDimensions(node.shape, node.displayLabel, {
    useAscii: graph.config.useAscii,
    padding: graph.config.boxBorderPadding,
  })
}

/**
 * The outline of a node's box at the size of its shape, as drawn on the
 * graph (mirrored while an RL or BT graph is drawn, see mirrorOutline). The grid may
 * give the box more room, but the walls of a row keep their distance from the
 * nearer end of the box, so the docks are judged on this outline before the
 * grid has its sizes.
 */
export function naturalOutline(graph: AsciiGraph, node: AsciiNode): BoxOutline {
  const { width, height } = boxShape(graph, node)
  const outline = boxOutline(node.shape, width, height, slantOf(node.shape, height), graph.config.useAscii)
  return graph.config.mirror ? mirrorOutline(outline, graph.config.mirror) : outline
}

/**
 * Get edge attachment point for a shape.
 */
export function getShapeAttachmentPoint(
  shape: AsciiNodeShape,
  dir: Direction,
  dimensions: ShapeDimensions,
  baseCoord: DrawingCoord
): DrawingCoord {
  const renderer = getShapeRenderer(shape)
  return renderer.getAttachmentPoint(dir, dimensions, baseCoord)
}
