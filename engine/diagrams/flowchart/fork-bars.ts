// ============================================================================
// ASCII renderer — fork and join as a bar
//
// A fork or join of a state diagram is a bar across its branches, without a
// name:
//
//        │         │
//        ▼         ▼
//   ━━━━━━━━━━━━━━━━━━━
//        │         │
//        ▼         ▼
//
// The node itself holds only a cell of the least room (see barDimensions) and
// draws nothing. Its edges are routed as bundles, which gives each branch its
// own column and a junction row where the lines meet (see edge-bundling.ts).
// After the edges are drawn the junction is taken apart: the bar lies on the
// first row behind the cell, from the outermost branch to the other outermost
// one with two characters more on each side (at least 5 wide), and every line
// ends on it or starts on it in its own column, the entering ones with an
// arrowhead of their own right before the bar. In LR the bar stands upright.
// A line against the flow ends or starts at the end of the bar instead (see
// bar-ends.ts), its arrow right behind it. RL and BT mirror the finished
// picture, the bar is its own mirror image.
// ============================================================================

import type { DrawingCoord } from '../../core/types.js'
import type { AsciiEdge, AsciiGraph, AsciiNode, EdgeBundle } from './graph-types.js'
import type { Role } from '../../core/picture.js'
import { joinLines, setRole } from '../../core/canvas.js'
import { barSides, isBarState } from './compact-state.js'
import { Up, Down, Left, Right } from './graph-types.js'
import { endMarkChar, type DrawnEnd } from './draw-arrowheads.js'
import { getNodeAttachmentPoint } from './draw-nodes.js'
import { gridToDrawingCoord, lineStart, lineToDrawing } from './grid-coords.js'
import { LINE_CHARS } from './draw-lines.js'
import { barLine, bundlesAt } from './bar-spans.js'
import { entersBarFromBehind, isAgainstFlow, isBarEnd } from './edge-ends.js'
import { drawUndersideEnd, undersideAcross, undersidesOf } from './bar-undersides.js'

/** How far the bar reaches beyond its outermost branches, on each side. */
const OVERHANG = 2

type Axis = 'x' | 'y'

/** The axis the flow runs along (the lines of the branches) and the one across it (the bar). */
interface Axes {
  along: Axis
  across: Axis
}

/** One line that ends on the bar or starts on it. */
interface Branch {
  /** Where the line stands across the flow. */
  across: number
  /** The row (column in LR) along the flow up to which the lines of the old junction run: the last row that has to be filled to reach the bar. */
  reach: number
  edge: AsciiEdge
}

/** The bar of a node: where it lies and the lines that meet it. */
interface Bar {
  node: AsciiNode
  axes: Axes
  /** The row (column in LR) of the bar along the flow. */
  row: number
  /** The column (row in LR) of the dock of the node, where its plain edges run. */
  dock: number
  /** Where the node ends and starts its lines: the rows (columns) of its entering and leaving dock. */
  entry: number
  exit: number
  entering: Branch[]
  leaving: Branch[]
  bundles: EdgeBundle[]
  /** The edges against the flow that meet the end of the bar (see bar-ends.ts). */
  sides: AsciiEdge[]
  /** The edges that enter the underside of the bar from the states below it (see bar-undersides.ts). */
  undersides: AsciiEdge[]
}

/** The characters of a bar and of the lines that run into it. */
interface Glyphs {
  bar: string
  /** The bar where a foreign line crosses it. */
  crossing: string
}

function axesOf(graph: AsciiGraph): Axes {
  return graph.config.graphDirection === 'LR' ? { along: 'x', across: 'y' } : { along: 'y', across: 'x' }
}

/** The point at `along` the flow and `across` it. */
function pointAt(axes: Axes, along: number, across: number): DrawingCoord {
  return { [axes.along]: along, [axes.across]: across } as unknown as DrawingCoord
}

function glyphsOf(graph: AsciiGraph, axes: Axes): Glyphs {
  const upright = axes.along === 'x'
  if (graph.config.useAscii) return { bar: upright ? '#' : '=', crossing: '+' }
  return upright ? { bar: '┃', crossing: '╂' } : { bar: '━', crossing: '┿' }
}

// ============================================================================
// What meets the bar
// ============================================================================

/** The drawing position along the flow of the junction of a bundle. */
function junctionAlong(graph: AsciiGraph, bundle: EdgeBundle, axes: Axes): number {
  return gridToDrawingCoord(graph, bundle.junctionPoint!)[axes.along]
}

/** Where the line of a bundled edge stands across the flow: the corner next to the junction on the path of the edge. */
function bundledAcross(graph: AsciiGraph, edge: AsciiEdge, axes: Axes): number {
  const path = edge.pathToJunction!
  const next = edge.bundle!.type === 'fan-in' ? path.at(-2)! : path[1]!
  return gridToDrawingCoord(graph, next)[axes.across]
}

/** The edges of the bundles that end at the node (fan-in) or start at it (fan-out), as branches. */
function bundledBranches(graph: AsciiGraph, bar: Pick<Bar, 'bundles' | 'axes'>, type: EdgeBundle['type']): Branch[] {
  return bar.bundles.filter(bundle => bundle.type === type).flatMap(bundle => {
    const reach = junctionAlong(graph, bundle, bar.axes)
    return bundle.edges.map(edge => ({ across: bundledAcross(graph, edge, bar.axes), reach, edge }))
  })
}

/**
 * The edges of the node that end on its dock by themselves: those in no bundle
 * of the node. They may be in a bundle at their other end (a fork that feeds
 * the bar); there the lines run down to the dock like single lines.
 */
function plainBranches(graph: AsciiGraph, node: AsciiNode, bar: Pick<Bar, 'dock' | 'entry' | 'exit' | 'bundles'>, entering: boolean): Branch[] {
  const bundled = new Set(bar.bundles.flatMap(bundle => bundle.edges))
  const edges = graph.edges.filter(edge => !bundled.has(edge) && !edge.fromFrame && !edge.toFrame && edge.from !== edge.to
    && !isAgainstFlow(graph, edge) && (entering ? edge.to === node : edge.from === node))
  // An arrowhead stands right before the entry, a line starts right behind the exit
  return edges.map(edge => ({ across: bar.dock, reach: entering ? bar.entry - 1 : bar.exit, edge }))
}

/**
 * The row (column in LR) the bar lies on, the middle of its line of the grid
 * (see barLine): the junction of the bundle that leaves the node, else the one
 * that enters it. Their lines then need no room beside the other lines of the
 * picture: the lines of the other bundle, and of a node without bundles, run
 * on as far as the bar.
 */
function barRow(graph: AsciiGraph, node: AsciiNode, axes: Axes): number {
  const cell = { ...node.gridCoord!, [axes.along]: barLine(graph, node) }
  return gridToDrawingCoord(graph, cell)[axes.along]
}

/** The bar of a node with the lines that meet it. */
function barOf(graph: AsciiGraph, node: AsciiNode): Bar {
  const axes = axesOf(graph)
  const { leaving, entering } = barSides(graph)
  const entryPoint = getNodeAttachmentPoint(graph, node, entering)
  const exitPoint = getNodeAttachmentPoint(graph, node, leaving)
  const bundles = bundlesAt(graph, node)
  const base = {
    node, axes, row: barRow(graph, node, axes), dock: entryPoint[axes.across],
    entry: entryPoint[axes.along], exit: exitPoint[axes.along], bundles,
  }
  return {
    ...base,
    entering: [...bundledBranches(graph, base, 'fan-in'), ...plainBranches(graph, node, base, true)],
    leaving: [...bundledBranches(graph, base, 'fan-out'), ...plainBranches(graph, node, base, false)],
    sides: graph.edges.filter(edge => edge.from !== edge.to && (edge.from === node || edge.to === node) && isBarEnd(edge, edge.from === node) && isAgainstFlow(graph, edge) && !entersBarFromBehind(graph, edge)),
    undersides: undersidesOf(graph, node),
  }
}

/**
 * The line of a bundled edge beside its bar, from the bar to the other end of
 * its label line (or from there to the bar for an edge that enters it): the
 * place for the label of the edge, longer than its segment on the grid, which
 * starts at the junction that has become the bar.
 */
export function stemOfBar(graph: AsciiGraph, edge: AsciiEdge): [DrawingCoord, DrawingCoord] {
  const axes = axesOf(graph)
  const leaving = edge.bundle!.type === 'fan-out'
  const [first, last] = lineToDrawing(graph, edge.labelLine) as [DrawingCoord, DrawingCoord]
  const node = leaving ? edge.from : edge.to
  const atBar = pointAt(axes, barRow(graph, node, axes), bundledAcross(graph, edge, axes))
  return leaving ? [atBar, last] : [first, atBar]
}

/** The columns (rows in LR) the lines meet the bar in, or the dock of a node without lines. */
function branchColumns(graph: AsciiGraph, bar: Bar): number[] {
  const columns = [...bar.entering, ...bar.leaving].map(branch => branch.across)
  columns.push(...bar.undersides.map(edge => undersideAcross(graph, edge)))
  return columns.length > 0 ? columns : [bar.dock]
}

// ============================================================================
// Drawing
// ============================================================================

/** Whether the position is on the canvas. */
function onCanvas(graph: AsciiGraph, p: DrawingCoord): boolean {
  return p.x >= 0 && p.y >= 0 && p.x < graph.canvas.length && p.y < (graph.canvas[0]?.length ?? 0)
}

function charAt(graph: AsciiGraph, p: DrawingCoord): string {
  return onCanvas(graph, p) ? graph.canvas[p.x]![p.y]! : ' '
}

function write(graph: AsciiGraph, p: DrawingCoord, char: string, role: Role | null): void {
  if (!onCanvas(graph, p)) return
  graph.canvas[p.x]![p.y] = char
  if (role !== null) setRole(graph.roleCanvas, p.x, p.y, role)
  else if (graph.roleCanvas[p.x]) graph.roleCanvas[p.x]![p.y] = null
}

/** The characters of the lines of the style, along the flow of the bar. */
function lineChar(graph: AsciiGraph, bar: Bar, edge: AsciiEdge): string {
  const chars = LINE_CHARS[edge.style][bar.axes.along === 'y' ? 'v' : 'h']
  return graph.config.useAscii ? chars.ascii : chars.unicode
}

/** Draw a line cell; where a foreign line already stands, the two are joined (a crossing). */
function drawLineCell(graph: AsciiGraph, p: DrawingCoord, char: string): void {
  write(graph, p, joinLines(charAt(graph, p), char) ?? char, 'line')
}

/** Blank the cell, unless a line of another edge crosses it: a crossing keeps the line that runs along the flow. */
function eraseCell(graph: AsciiGraph, bar: Bar, p: DrawingCoord): void {
  const char = charAt(graph, p)
  const crossingKept = char === '┼' ? (bar.axes.along === 'y' ? '│' : '─') : undefined
  write(graph, p, crossingKept ?? ' ', crossingKept ? 'line' : null)
}

/** Blank the cells of the old junctions: their rows from the outermost branch to the outer dock, and the shared line to the dock. */
function eraseJunctions(graph: AsciiGraph, bar: Bar): void {
  for (const bundle of bar.bundles) {
    const junction = junctionAlong(graph, bundle, bar.axes)
    const edges = bundle.edges.map(edge => bundledAcross(graph, edge, bar.axes))
    for (let at = Math.min(...edges, bar.dock); at <= Math.max(...edges, bar.dock); at++) {
      eraseCell(graph, bar, pointAt(bar.axes, junction, at))
    }
    const [from, to] = bundle.type === 'fan-in' ? [junction, bar.entry] : [bar.exit, junction]
    for (let at = Math.min(from, to); at <= Math.max(from, to); at++) eraseCell(graph, bar, pointAt(bar.axes, at, bar.dock))
  }
  // The arrowheads and connectors the plain edges put on the dock cells
  for (let at = bar.entry - 1; at <= bar.exit; at++) eraseCell(graph, bar, pointAt(bar.axes, at, bar.dock))
}

/** Draw the bar on its row, from the outermost branch with its overhang on each side. */
function drawBar(graph: AsciiGraph, bar: Bar): void {
  const glyphs = glyphsOf(graph, bar.axes)
  const columns = branchColumns(graph, bar)
  const crossesVertically = (char: string) => (bar.axes.along === 'x' ? '─┼┬┴├┤-+' : '│┼┬┴├┤|+').includes(char)
  for (let at = Math.min(...columns) - OVERHANG; at <= Math.max(...columns) + OVERHANG; at++) {
    const p = pointAt(bar.axes, bar.row, at)
    const crossed = !columns.includes(at) && crossesVertically(charAt(graph, p)) && charAt(graph, p) !== ' '
    write(graph, p, crossed ? glyphs.crossing : glyphs.bar, 'border')
  }
}

/** The direction an arrowhead before the bar points in: along the flow. */
function flowDirection(graph: AsciiGraph) {
  return barSides(graph).leaving
}

/** Draw the lines that enter the bar: down to the row before it, with an end mark of their own. */
function drawEntering(graph: AsciiGraph, bar: Bar): void {
  const marked = new Set<number>()
  for (const { across, reach, edge } of bar.entering) {
    const last = bar.row - 1
    for (let at = reach; at < last; at++) drawLineCell(graph, pointAt(bar.axes, at, across), lineChar(graph, bar, edge))
    if (marked.has(across)) continue
    marked.add(across)
    const end = edge.endEnd
    const mark = end === 'none' ? lineChar(graph, bar, edge) : endMarkChar(flowDirection(graph), end, graph.config.useAscii)
    write(graph, pointAt(bar.axes, last, across), mark, end === 'none' ? 'line' : 'arrow')
  }
}

/** Draw the lines that leave the bar: from the row behind it to the start of the lines the edges drew themselves. */
function drawLeaving(graph: AsciiGraph, bar: Bar): void {
  for (const { across, reach, edge } of bar.leaving) {
    for (let at = bar.row + 1; at <= reach; at++) drawLineCell(graph, pointAt(bar.axes, at, across), lineChar(graph, bar, edge))
  }
}

/** The side of the bar an edge against the flow meets: +1 at the end behind the last branch (right, below in LR), -1 at the one before the first. */
function sideOfEnd(bar: Bar, edge: AsciiEdge): number {
  return ((edge.from === bar.node ? edge.startDir : edge.endDir)[bar.axes.across] - 1)
}

/** The point an edge against the flow ends or starts on at the node of the bar, where the node cell holds the dock. */
function dockOfSide(graph: AsciiGraph, bar: Bar, edge: AsciiEdge): DrawingCoord {
  const leaving = edge.from === bar.node
  return lineToDrawing(graph, [leaving ? edge.path[0]! : edge.path.at(-1)!])[0]!
}

/** Blank the cells the lines against the flow put on their docks: the bar lies over them. */
function eraseSideDocks(graph: AsciiGraph, bar: Bar): void {
  for (const edge of bar.sides) eraseCell(graph, bar, dockOfSide(graph, bar, edge))
}

/** Put the end marks of the lines against the flow that end on the bar right behind its end, pointing at it. */
function drawSideEnds(graph: AsciiGraph, bar: Bar): void {
  const columns = branchColumns(graph, bar)
  for (const edge of bar.sides.filter(e => e.to === bar.node && e.endEnd !== 'none')) {
    const side = sideOfEnd(bar, edge)
    const end = side > 0 ? Math.max(...columns) + OVERHANG : Math.min(...columns) - OVERHANG
    const towards = bar.axes.across === 'x' ? (side > 0 ? Left : Right) : (side > 0 ? Up : Down)
    write(graph, pointAt(bar.axes, bar.row, end + side), endMarkChar(towards, edge.endEnd as DrawnEnd, graph.config.useAscii), 'arrow')
  }
}

/**
 * Replace the junctions of the fork and join nodes of a state diagram by bars.
 * Runs after the edges are drawn and before the labels, which then keep clear of the bars.
 */
export function drawForkBars(graph: AsciiGraph): void {
  for (const node of graph.nodes.filter(isBarState)) {
    const bar = barOf(graph, node)
    eraseJunctions(graph, bar)
    eraseSideDocks(graph, bar)
    drawBar(graph, bar)
    drawSideEnds(graph, bar)
    drawEntering(graph, bar)
    drawLeaving(graph, bar)
    for (const edge of bar.undersides) drawUndersideEnd(graph, edge, bar.row)
  }
}
