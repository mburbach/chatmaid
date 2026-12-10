// ============================================================================
// Flowchart graph types — the grid-based model of the layout and drawing
//
// Ported from AlexanderGrooff/mermaid-ascii (Go).
// Nodes sit on a logical grid, edges are paths over it, and the drawer turns
// both into characters. Used by flowcharts and state diagrams.
// ============================================================================

import type { MirrorAxis } from './shapes/outline.js'
import type { Canvas, DrawingCoord, RenderConfig, RoleCanvas } from '../../core/types.js'
import type { NodeShape, EdgeEnd } from './types.js'
import type { FineLines } from './fine-lines.js'
import type { BlockGeometry } from './grid-block.js'
import type { FrameGrid } from './frame-grid.js'
import type { BoxTrim } from './box-trim.js'
import type { DockLedger } from './dock-ledger.js'
import type { OccupiedGrid } from './occupied-grid.js'

/**
 * Shape type for ASCII rendering — maps parser shapes to ASCII renderers.
 * Most shapes from the parser are supported, with fallback to 'rectangle'.
 */
export type AsciiNodeShape = NodeShape

/** Logical grid coordinate — nodes occupy 3x3 blocks on this grid. */
export interface GridCoord {
  x: number
  y: number
}

/**
 * Direction constants model positions on a node's 3x3 grid block.
 * Each node occupies grid cells [x..x+2, y..y+2].
 * Directions are offsets into that block, used for edge attachment points.
 *
 *   (0,0) UL   (1,0) Up   (2,0) UR
 *   (0,1) Left (1,1) Mid  (2,1) Right
 *   (0,2) LL   (1,2) Down (2,2) LR
 */
export interface Direction {
  readonly x: number
  readonly y: number
}

export const Up: Direction         = { x: 1, y: 0 }
export const Down: Direction       = { x: 1, y: 2 }
export const Left: Direction       = { x: 0, y: 1 }
export const Right: Direction      = { x: 2, y: 1 }
export const UpperRight: Direction = { x: 2, y: 0 }
export const UpperLeft: Direction  = { x: 0, y: 0 }
export const LowerRight: Direction = { x: 2, y: 2 }
export const LowerLeft: Direction  = { x: 0, y: 2 }
export const Middle: Direction     = { x: 1, y: 1 }

/** A node in the ASCII graph, positioned on the grid. */
export interface AsciiNode {
  /** Unique identity key — the original node ID from the parser (e.g. "A", "B"). */
  name: string
  /** Human-readable label for rendering inside the box (e.g. "Web Server"). */
  displayLabel: string
  /** Node shape from the parser (e.g. "rectangle", "diamond", "circle"). */
  shape: AsciiNodeShape
  index: number
  gridCoord: GridCoord | null
  drawingCoord: DrawingCoord | null
  drawing: Canvas | null
  drawn: boolean
  styleClassName: string
  styleClass: AsciiStyleClass
}

/** Style class for colored node text (ported from Go's classDef). */
interface AsciiStyleClass {
  name: string
  styles: Record<string, string>
}

/** Edge line style for ASCII rendering. */
export type AsciiEdgeStyle = 'solid' | 'dotted' | 'thick'

/** An edge in the ASCII graph, with a routed path. */
export interface AsciiEdge {
  /** Set when the edge may not enter the underside of its bar: its straight way up is taken by another line (see bar-undersides.ts). */
  noUnderside?: boolean
  /**
   * The source node. For an edge that leaves a subgraph frame (fromFrame) it is
   * the proxy: a member of the frame that stands in for it in the layout (see
   * frame-proxies.ts). The proxy is never a dock; ask edge-ends.ts.
   */
  from: AsciiNode
  /** The target node, or the proxy of toFrame. */
  to: AsciiNode
  /** Set if the edge starts at the frame of a subgraph instead of at a node. */
  fromFrame?: AsciiSubgraph
  /** Set if the edge ends at the frame of a subgraph instead of at a node. */
  toFrame?: AsciiSubgraph
  text: string
  path: GridCoord[]
  labelLine: GridCoord[]
  startDir: Direction
  endDir: Direction
  /** Line style: solid (default), dotted (-.->) or thick (==>) */
  style: AsciiEdgeStyle
  /** What sits at the start (source end) of the edge */
  startEnd: EdgeEnd
  /** What sits at the end (target end) of the edge */
  endEnd: EdgeEnd
  /** Bundle this edge belongs to (if any). Set during bundling analysis. */
  bundle?: EdgeBundle
  /**
   * For bundled edges: path from source/target to the junction point.
   * The full visual path is: pathToJunction + bundle.sharedPath (for fan-in)
   * or bundle.sharedPath + pathToJunction (for fan-out).
   */
  pathToJunction?: GridCoord[]
  /**
   * How many edges between the same two nodes in the same direction come
   * before this one. Such parallel edges run side by side (see edgeOwner).
   */
  parallel?: number
  /** Where the edge leaves its source in a planned fan-out of mixed styles (see fan-out-plan.ts). */
  fanOut?: FanOutSlot
  /** Set if the second search for fewer crossings moved the edge off its first route (see crossing-retry.ts). */
  rerouted?: boolean
}

/** The dock of an edge in a planned fan-out and the place of the edge in the routing order. */
export interface FanOutSlot {
  /** The side of the source the edge leaves by. */
  side: Direction
  /** Index of the dock among the docks the side offers (see sideDocks). */
  dock: number
  /** How many docks the side offers the fan-out: at least those of all its edges. */
  docks: number
  /** The edges of one fan-out are routed in the order of their rank, the lowest first. */
  rank: number
  /** The track the edge runs on, counted from the box: edges of equal distance from the middle, one on each side, share it. */
  track: number
}

/** What a note belongs to: a state with a box, or a composite state (its frame). */
export type NoteAnchor = AsciiNode | AsciiSubgraph

/** A note beside a state, as the layout sees it: `side` is the side on the canvas as laid out (RL is mirrored afterwards). */
export interface AsciiNote {
  anchor: NoteAnchor
  side: 'left' | 'right'
  lines: string[]
}

/**
 * The notes on one side of one state, stacked top to bottom. They have a
 * column of the grid to themselves (see note-layout.ts); `column` is -1 for
 * the room left of the grid.
 */
export interface NoteStack {
  anchor: NoteAnchor
  side: 'left' | 'right'
  notes: AsciiNote[]
  column: number
  /** Grid row of the straight edge that runs through the column between the anchor and the state beside it; the notes stand above it. */
  edgeRow?: number
}

/** A subgraph container with bounding box for rendering. */
export interface AsciiSubgraph {
  /** Identity key — the subgraph ID from the parser, as an edge names it. */
  id: string
  /** Label shown in the frame title. */
  name: string
  nodes: AsciiNode[]
  parent: AsciiSubgraph | null
  children: AsciiSubgraph[]
  minX: number
  minY: number
  maxX: number
  maxY: number
  /** Optional direction override for layout within this subgraph (LR or TD). */
  direction?: 'LR' | 'TD'
}

/** Layout configuration of the flowchart drawer, built from the RenderConfig. */
export interface LayoutConfig extends RenderConfig {
  /** Horizontal spacing between nodes. Default: 5 */
  paddingX: number
  /** Vertical spacing between nodes. Default: 5 */
  paddingY: number
  /** Padding inside node boxes. Default: 1 */
  boxBorderPadding: number
  /** Graph direction: "LR" or "TD". */
  graphDirection: 'LR' | 'TD'
  /** The axis the finished picture is mirrored along (RL: 'x', BT: 'y'), the boxes keeping their true drawing (see direction-flip.ts). */
  mirror: MirrorAxis | null
  /** Indexes in `edges` that the second search for fewer crossings must leave alone (see crossing-retry.ts). */
  noCrossingRetry?: ReadonlySet<number>
  /** Whether the second search for fewer crossings may let a box grow for a dock, within limits (see growthLimiter in node-docks.ts). */
  retryGrowth?: boolean
  /** Indexes in `edges` that join no bundle: a branch of a bundle that crossed foreign lines (see bundle-crossings.ts). */
  unbundled?: ReadonlySet<number>
}

/** Full ASCII graph state used during layout and rendering. */
export interface AsciiGraph {
  nodes: AsciiNode[]
  edges: AsciiEdge[]
  canvas: Canvas
  /** Role canvas — tracks the role of each character for colored output. */
  roleCanvas: RoleCanvas
  /** Grid occupancy map — maps "x,y" keys to node references. */
  grid: OccupiedGrid
  columnWidth: Map<number, number>
  rowHeight: Map<number, number>
  /** Lines of the grid without width or height of their own (see fine-lines.ts). */
  fineLines: FineLines
  /** The measures of the blocks of all nodes (see grid-block.ts). */
  block: BlockGeometry
  subgraphs: AsciiSubgraph[]
  /** The notes beside states, as parsed. */
  notes: AsciiNote[]
  /** The notes that get drawn, by stack; set by planNotes during the layout. */
  noteStacks: NoteStack[]
  /** What of its box each node is drawn without (see box-trim.ts); set once the grid sizes are settled. */
  boxTrims: Map<AsciiNode, BoxTrim>
  /** The frame lines of the subgraphs in the grid (see frame-grid.ts); none until they are inserted. */
  frames: FrameGrid
  config: LayoutConfig
  /** Edge bundles for parallel link visualization. Set during bundling analysis. */
  bundles: EdgeBundle[]
  /** Which edge ends sit on which dock; kept in step with edge.path (see dock-ledger.ts). */
  docks: DockLedger
  /** The edges whose label found no spot at its line when it was drawn (see DrawnLabels.lost); set by drawEdgeLabels. */
  lostLabels: AsciiEdge[]
  /** Whether the second search for fewer crossings found nothing and left out a dock that would have made a box grow (see crossing-retry.ts). */
  refusedGrowth: boolean
  /** Indexes in `edges` of bundled edges whose own leg crosses a foreign line (see bundle-crossings.ts); set by the routing. */
  crossedBranches: number[]
}

// ============================================================================
// Coordinate helpers
// ============================================================================

export function gridCoordEquals(a: GridCoord, b: GridCoord): boolean {
  return a.x === b.x && a.y === b.y
}

/** Compare directions by value (not reference). */
export function dirEquals(a: Direction, b: Direction): boolean {
  return a.x === b.x && a.y === b.y
}

export function drawingCoordEquals(a: DrawingCoord, b: DrawingCoord): boolean {
  return a.x === b.x && a.y === b.y
}

/** Coordinates are far below this, so one number stands for one cell. */
const KEY_ROW = 100003

/** The keys made so far: the search asks for the same few cells over and over. */
const gridKeys = new Map<number, string>()
/** The cache is dropped at this size, so a huge search cannot fill the memory. */
const MAX_GRID_KEYS = 2_000_000

/**
 * One number for a cell, for tables that are looked up at every step of a search.
 * Unique for coordinates from 0 to KEY_ROW - 1, as the grid has them.
 */
export function gridCellNumber(c: GridCoord): number {
  return c.x * KEY_ROW + c.y
}

/** Key for storing GridCoord in a Map. */
export function gridKey(c: GridCoord): string {
  const cell = gridCellNumber(c)
  let key = gridKeys.get(cell)
  if (key === undefined) {
    key = `${c.x},${c.y}`
    if (gridKeys.size >= MAX_GRID_KEYS) gridKeys.clear()
    gridKeys.set(cell, key)
  }
  return key
}

/** The coordinate a gridKey stands for. */
export function gridCoordFromKey(key: string): GridCoord {
  const comma = key.indexOf(',')
  return { x: Number(key.slice(0, comma)), y: Number(key.slice(comma + 1)) }
}

/** Default empty style class. */
export const EMPTY_STYLE: AsciiStyleClass = { name: '', styles: {} }

// ============================================================================
// Edge bundling types
// ============================================================================

/**
 * Edge bundle — groups edges that share a common source or target end (a node
 * or a subgraph frame, see edge-ends.ts and bundle-ends.ts).
 * Used to visually merge parallel links before they reach the shared end.
 *
 * For fan-in (A & B --> C): multiple sources converge to one target.
 * For fan-out (A --> B & C): one source diverges to multiple targets.
 */
export interface EdgeBundle {
  /** Bundle type: fan-in = many→one, fan-out = one→many */
  type: 'fan-in' | 'fan-out'
  /** Edges in this bundle */
  edges: AsciiEdge[]
  /** Junction point where edges merge/split — set during routing */
  junctionPoint: GridCoord | null
  /** Path from junction to shared end (drawn once for all edges) */
  sharedPath: GridCoord[]
  /** Direction when entering/exiting the junction */
  junctionDir: Direction
  /** Direction when entering/exiting the shared end */
  sharedNodeDir: Direction
}
