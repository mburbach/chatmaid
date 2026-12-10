// ============================================================================
// ASCII renderer — swimlanes
//
// With two or more top-level subgraphs, every top-level subgraph becomes a
// lane: a band across the flow direction, in declaration order. The position
// along the flow is shared by all lanes (a node stands one level behind its
// predecessor, whatever lane that one is in). Nodes outside any subgraph get
// an unframed band in front of the lanes.
// ============================================================================

import type { AsciiGraph, AsciiNode, AsciiSubgraph, GridCoord } from './graph-types.js'
import { hasFrameEnd } from './edge-ends.js'
import { flowPairs, type FlowPair } from './flow-pairs.js'
import { reserveBlock } from './grid-block.js'
import { getNodeSubgraph } from './grid-subgraphs.js'

/** A band of the picture: a lane, or null for the unframed band of free nodes. */
type Band = AsciiSubgraph | null

/** Where a node stands: its level along the flow and its slot across the flow, inside its band. */
interface Cell {
  level: number
  slot: number
}

/** Lane facts that do not change while a graph is laid out; computed once per graph. */
interface LaneInfo {
  lanes: AsciiSubgraph[]
  laneOfNode: Map<AsciiNode, Band>
}

const laneInfos = new WeakMap<AsciiGraph, LaneInfo>()

function infoOf(graph: AsciiGraph): LaneInfo {
  let info = laneInfos.get(graph)
  if (info === undefined) {
    const lanes = graph.subgraphs.filter(sg => sg.parent === null && sg.nodes.length > 0)
    const laneOfNode = new Map(graph.nodes.map(node => [node, topLaneOf(graph, node, lanes)]))
    info = { lanes, laneOfNode }
    laneInfos.set(graph, info)
  }
  return info
}

/** The lane (top-level subgraph) a node stands in, or null for a free node. */
function topLaneOf(graph: AsciiGraph, node: AsciiNode, lanes: AsciiSubgraph[]): Band {
  let sg = getNodeSubgraph(graph, node)
  while (sg !== null && sg.parent !== null) sg = sg.parent
  return sg !== null && lanes.includes(sg) ? sg : null
}

function laneOf(graph: AsciiGraph, node: AsciiNode): Band {
  return infoOf(graph).laneOfNode.get(node) ?? null
}

/** The top-level subgraphs that hold nodes; these are the lanes. */
export function findLanes(graph: AsciiGraph): AsciiSubgraph[] {
  return infoOf(graph).lanes
}

/** Whether the subgraph is drawn as a lane. */
export function isLane(graph: AsciiGraph, sg: AsciiSubgraph): boolean {
  return hasLanes(graph) && findLanes(graph).includes(sg)
}

/** Whether the diagram is drawn as swimlanes. */
export function hasLanes(graph: AsciiGraph): boolean {
  return findLanes(graph).length >= 2
}

/** Place every node into the band of its lane. */
export function placeNodesInLanes(graph: AsciiGraph): void {
  const flowLevels = levelsAlong(graph.nodes, flowEdges(graph))
  const cells = new Map<AsciiNode, Cell>()
  const offsets = new Map<Band, number>()
  let offset = 0
  for (const band of bandsOf(graph)) {
    const slotCount = assignSlots(graph, band, flowLevels, cells)
    offsets.set(band, offset)
    offset += slotCount
  }
  for (const node of graph.nodes) {
    const cell = cells.get(node)!
    const across = offsets.get(laneOf(graph, node))! + cell.slot
    reserveBlock(graph, node, coordinate(graph, cell.level, across))
  }
}

/** The bands in drawing order: the unframed band first (only if needed), then the lanes. */
function bandsOf(graph: AsciiGraph): Band[] {
  const hasFreeNodes = graph.nodes.some(node => laneOf(graph, node) === null)
  return hasFreeNodes ? [null, ...findLanes(graph)] : findLanes(graph)
}

/** Whether the lane lays its nodes out across the flow of the diagram. */
function runsAcross(graph: AsciiGraph, band: Band): band is AsciiSubgraph {
  return band !== null && band.direction !== undefined && band.direction !== graph.config.graphDirection
}

/**
 * The pairs that decide the level along the flow: edges inside an across-lane do not,
 * and neither do edges that end at a frame: they run from lane to lane.
 */
function flowEdges(graph: AsciiGraph): FlowPair[] {
  return flowPairs(graph).filter(pair => !hasFrameEnd(pair.edge)).filter(pair => {
    const lane = laneOf(graph, pair.from)
    return !(runsAcross(graph, lane) && lane === laneOf(graph, pair.to))
  })
}

/**
 * Level of every node as the longest path from a start node. Edges that
 * close a cycle (back edges) are ignored so they cannot push levels up.
 */
function levelsAlong(nodes: AsciiNode[], pairs: FlowPair[]): Map<AsciiNode, number> {
  const forward = withoutBackEdges(nodes, pairs)
  const levels = new Map<AsciiNode, number>(nodes.map(node => [node, 0]))
  for (let pass = 0; pass < nodes.length; pass++) {
    let changed = false
    for (const pair of forward) {
      const wanted = levels.get(pair.from)! + 1
      if (wanted > levels.get(pair.to)!) {
        levels.set(pair.to, wanted)
        changed = true
      }
    }
    if (!changed) break
  }
  return levels
}

/** The pairs left after dropping the ones that point back to a node still being visited. */
function withoutBackEdges(nodes: AsciiNode[], pairs: FlowPair[]): FlowPair[] {
  const state = new Map<AsciiNode, 'open' | 'done'>()
  const back = new Set<FlowPair>()
  const visit = (node: AsciiNode): void => {
    state.set(node, 'open')
    for (const pair of pairs.filter(p => p.from === node)) {
      const target = state.get(pair.to)
      if (target === 'open') back.add(pair)
      else if (target === undefined) visit(pair.to)
    }
    state.set(node, 'done')
  }
  for (const node of nodes) if (!state.has(node)) visit(node)
  return pairs.filter(pair => !back.has(pair))
}

/** Give every node of the band a free cell. Returns how many slots the band needs. */
function assignSlots(
  graph: AsciiGraph, band: Band,
  flowLevels: Map<AsciiNode, number>, cells: Map<AsciiNode, Cell>,
): number {
  const members = graph.nodes.filter(node => laneOf(graph, node) === band)
  const innerLevels = runsAcross(graph, band)
    ? levelsAlong(members, flowPairs(graph).filter(p => !hasFrameEnd(p.edge) && members.includes(p.from) && members.includes(p.to)))
    : null
  const taken = new Set<string>()
  let slotCount = 1
  for (const node of members) {
    const level = flowLevels.get(node)!
    let slot = innerLevels?.get(node) ?? 0
    while (taken.has(`${level},${slot}`)) slot++
    taken.add(`${level},${slot}`)
    cells.set(node, { level, slot })
    slotCount = Math.max(slotCount, slot + 1)
  }
  return slotCount
}

/** Grid position of a cell: `level` along the flow, `across` across it. */
function coordinate(graph: AsciiGraph, level: number, across: number): GridCoord {
  return graph.config.graphDirection === 'LR'
    ? { x: level * graph.block.stride, y: across * graph.block.stride }
    : { x: across * graph.block.stride, y: level * graph.block.stride }
}

