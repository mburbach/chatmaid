// ============================================================================
// Mindmap layout
//
// The root is a box in the middle. The main branches are split in two: the
// first ones go to the right, the rest to the left, which is the right side
// seen in a mirror. Both sides are centered on the row of the box, one blank
// row separates two main branches. A side joins the box by a column of
// connector glyphs and a dash:
//
//   Budget ─┬─ Risiken ─┐               ┌─ Ziele ─┬─ Umsatz +20 %
//
// The result is rows of cells; their x positions follow from the widths.
// ============================================================================

import { checkBudget, checkPictureSize } from '../../core/budget.js'
import type { Charset, BoxChars } from './charset.js'
import type { MindNode, Mindmap } from './types.js'
import { blankCell, connectorCell, mirrorRow, padLeft, rowWidth, textCell, widthOf, type Cell, type Row } from './cells.js'
import { columnCells, stackItems, type Item } from './branch.js'
import { BOX_ROLE, JOINT_ROLE, TEXT_ROLE, branchRole } from './roles.js'

/** One side of the root: its rows, joined to the box, and the rows where its main branches stand. */
interface Side {
  rows: Row[]
  anchors: number[]
  roles: Item['role'][]
}

const leafCount = (node: MindNode): number =>
  node.children.length === 0 ? 1 : node.children.reduce((sum, child) => sum + leafCount(child), 0)

/** The rows of a side: one for each leaf plus a blank row between two main branches. */
const rowsOf = (items: Item[]): number =>
  items.reduce((sum, item) => sum + leafCount(item.node), Math.max(0, items.length - 1))

/** The first main branches go right until they hold half of the rows, the rest go left. */
export function splitBranches(items: Item[]): { right: Item[]; left: Item[] } {
  const total = items.reduce((sum, item) => sum + leafCount(item.node), 0)
  let held = 0
  let count = 0
  while (count < items.length && held * 2 < total) held += leafCount(items[count++]!.node)
  return { right: items.slice(0, count), left: items.slice(count) }
}

function buildSide(items: Item[], charset: Charset): Side {
  const stack = stackItems(items, true, charset)
  const dash = `${charset.connector.horizontal} `
  const isAnchor = new Set(stack.anchors)
  const rows = stack.rows.map((row, r) => [
    connectorCell(isAnchor.has(r) ? dash : '  ', stack.roles[r]!),
    ...row,
  ])
  return { rows, anchors: stack.anchors, roles: stack.roles }
}

const emptyRows = (count: number): Row[] => Array.from({ length: count }, () => [])

/**
 * Where the first row of a side goes: centered on the middle, but moved so
 * that the middle row meets the column of the side, or its dash would hang in
 * the air (a side with one main branch has its only anchor there).
 */
function offsetOf(side: Side, count: number, middle: number): number {
  const centered = Math.floor((count - side.rows.length) / 2)
  if (side.anchors.length === 0) return centered
  const first = side.anchors[0]! + centered
  const last = side.anchors[side.anchors.length - 1]! + centered
  return centered + Math.max(0, middle - last) - Math.max(0, first - middle)
}

/** Where everything stands in the picture, in rows from its top. */
interface Frame {
  count: number
  middle: number
  rightOffset: number
  leftOffset: number
}

/** Rows above the first side row and below the last one are added where an offset says so. */
function frameOf(right: Side, left: Side): Frame {
  const rows = Math.max(right.rows.length, left.rows.length, 3)
  const middle = Math.floor(rows / 2)
  const offsets = [offsetOf(right, rows, middle), offsetOf(left, rows, middle)]
  const top = Math.min(0, middle - 1, ...offsets)
  const [rightOffset, leftOffset] = offsets.map(offset => offset - top) as [number, number]
  const count = Math.max(middle - top + 2, rightOffset + right.rows.length, leftOffset + left.rows.length)
  return { count, middle: middle - top, rightOffset, leftOffset }
}

/** The side placed in a frame: blank rows around it, its anchors and roles moved with it. */
function placed(side: Side, offset: number, count: number): Side {
  const below = count - offset - side.rows.length
  return {
    rows: [...emptyRows(offset), ...side.rows, ...emptyRows(below)],
    anchors: side.anchors.map(anchor => anchor + offset),
    roles: [...Array<Item['role']>(offset).fill(JOINT_ROLE), ...side.roles, ...Array<Item['role']>(below).fill(JOINT_ROLE)],
  }
}

function boxRows(root: MindNode, hasLeft: boolean, hasRight: boolean, charset: Charset): Row[] {
  const box: BoxChars = root.shape === 'plain' || root.shape === 'square' ? charset.squareBox : charset.roundBox
  const inner = widthOf(root.text) + 2
  const edge = (left: string, right: string): Row => [
    textCell(left + box.horizontal.repeat(inner) + right, BOX_ROLE),
  ]
  const { parent, middle } = charset.connector
  return [
    edge(box.topLeft, box.topRight),
    [
      textCell(hasLeft ? parent : box.vertical, BOX_ROLE),
      textCell(` ${root.text} `, TEXT_ROLE),
      textCell(hasRight ? middle : box.vertical, BOX_ROLE),
    ],
    edge(box.bottomLeft, box.bottomRight),
  ]
}

/** The cells between a side and the box: the column of glyphs and the dash. */
function joinCells(side: Side, column: Cell[], row: number, middle: number, charset: Charset): { column: Cell; dash: Cell } {
  if (side.anchors.length === 0) return { column: blankCell(0), dash: blankCell(0) }
  const dash = row === middle ? connectorCell(charset.connector.horizontal, JOINT_ROLE) : blankCell(1)
  return { column: column[row]!, dash }
}

/** All rows of the picture, left to right: left side, joint, box, joint, right side. */
function assemble(root: MindNode, right: Side, left: Side, charset: Charset): Row[] {
  const { count, middle, rightOffset, leftOffset } = frameOf(right, left)
  const [r, l] = [placed(right, rightOffset, count), placed(left, leftOffset, count)]
  const box = boxRows(root, left.anchors.length > 0, right.anchors.length > 0, charset)
  const boxWidth = rowWidth(box[0]!)
  const mirrored = l.rows.map(row => mirrorRow(row, charset))
  const leftWidth = Math.max(...mirrored.map(rowWidth))
  const columns = [l, r].map(side => columnCells(side.rows.length, middle, side.anchors, side.roles, charset))
  return Array.from({ length: count }, (_, y) => {
    checkBudget()
    const leftJoin = joinCells(l, columns[0]!, y, middle, charset)
    const rightJoin = joinCells(r, columns[1]!, y, middle, charset)
    const boxRow = box[y - middle + 1] ?? [blankCell(boxWidth)]
    return [
      ...padLeft(mirrored[y]!, leftWidth),
      ...mirrorRow([leftJoin.column], charset),
      leftJoin.dash,
      ...boxRow,
      rightJoin.dash,
      rightJoin.column,
      ...r.rows[y]!,
    ]
  })
}

/** The rows of the whole mindmap. */
export function layoutMindmap(mindmap: Mindmap, charset: Charset): Row[] {
  const root = mindmap.root!
  const items = root.children.map((node, i) => ({ node, role: branchRole(i) }))
  const { right, left } = splitBranches(items)
  checkPictureSize(0, Math.max(rowsOf(right), rowsOf(left)))
  return assemble(root, buildSide(right, charset), buildSide(left, charset), charset)
}

