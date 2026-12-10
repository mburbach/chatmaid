// ============================================================================
// Mindmap branches
//
// A subtree laid out to the right of its parent's text. The children are
// stacked, one row for each leaf; the parent stands in the middle of its
// first and last child, joined to them by a column of connector glyphs:
//
//   Entwicklung ─┬─ Backend
//                └─ Frontend
// ============================================================================

import type { Role } from '../../core/picture.js'
import { checkBudget } from '../../core/budget.js'
import type { Charset, Connector } from './charset.js'
import type { MindNode } from './types.js'
import { blankCell, connectorCell, textCell, widthOf, type Cell, type Row } from './cells.js'
import { JOINT_ROLE } from './roles.js'

/** A node with the color slot of the main branch it belongs to. */
export interface Item {
  node: MindNode
  role: Role
}

/** The rows of a subtree and the row where its node stands. */
interface Block {
  rows: Row[]
  anchor: number
}

/** The rows of stacked blocks, the row of each block's node and the role that owns each row. */
export interface Stack {
  rows: Row[]
  anchors: number[]
  roles: Role[]
}

/** The text of a node with the brackets of its shape. */
export function labelOf(node: MindNode, charset: Charset): string {
  const [open, close] = charset.brackets[node.shape]
  return `${open}${node.text}${close}`
}

/** The glyph of the column in row `r`: `parent` is the row of the parent, `anchors` those of the children. */
function glyphAt(r: number, parent: number, anchors: number[], isAnchor: Set<number>, c: Connector): string {
  const first = anchors[0]!
  const last = anchors[anchors.length - 1]!
  if (anchors.length === 1) return r === parent ? c.horizontal : ' '
  if (r === parent) {
    if (r === first) return c.parentFirst
    if (r === last) return c.parentLast
    return isAnchor.has(r) ? c.parentMiddle : c.parent
  }
  if (r === first) return c.first
  if (r === last) return c.last
  if (isAnchor.has(r)) return c.middle
  return r > first && r < last ? c.vertical : ' '
}

/** The column cells of `count` rows; `roles` tells which role owns each row. */
export function columnCells(count: number, parent: number, anchors: number[], roles: Role[], charset: Charset): Cell[] {
  const isAnchor = new Set(anchors)
  return Array.from({ length: count }, (_, r) => connectorCell(glyphAt(r, parent, anchors, isAnchor, charset.connector), roles[r] ?? JOINT_ROLE))
}

/** The dash in front of a child; blank in a row without a child. */
const stemCell = (isChild: boolean, role: Role, charset: Charset) =>
  connectorCell(isChild ? `${charset.connector.horizontal} ` : '  ', role)

/** The blocks of the items one under the other, with a blank row between them if `gap`. */
export function stackItems(items: Item[], gap: boolean, charset: Charset): Stack {
  const stack: Stack = { rows: [], anchors: [], roles: [] }
  items.forEach((item, i) => {
    checkBudget()
    if (gap && i > 0) {
      stack.rows.push([])
      stack.roles.push(JOINT_ROLE)
    }
    const block = blockOf(item, charset)
    stack.anchors.push(stack.rows.length + block.anchor)
    stack.rows.push(...block.rows)
    stack.roles.push(...block.rows.map(() => item.role))
  })
  return stack
}

/** The row of a node in front of its children: its text where the parent is, blanks elsewhere. */
function headCells(label: string, isParent: boolean, role: Role, charset: Charset): Cell[] {
  if (!isParent) return [blankCell(widthOf(label) + 2)]
  return [textCell(label, role), connectorCell(` ${charset.connector.horizontal}`, role)]
}

/** A subtree: a leaf is its text, a node with children is joined to the stack of them. */
function blockOf({ node, role }: Item, charset: Charset): Block {
  const label = labelOf(node, charset)
  if (node.children.length === 0) return { rows: [[textCell(label, role)]], anchor: 0 }
  const stack = stackItems(node.children.map(child => ({ node: child, role })), false, charset)
  const parent = Math.floor((stack.anchors[0]! + stack.anchors[stack.anchors.length - 1]!) / 2)
  const column = columnCells(stack.rows.length, parent, stack.anchors, stack.roles, charset)
  const isAnchor = new Set(stack.anchors)
  const rows = stack.rows.map((row, r) => [
    ...headCells(label, r === parent, role, charset),
    column[r]!,
    stemCell(isAnchor.has(r), role, charset),
    ...row,
  ])
  return { rows, anchor: parent }
}

