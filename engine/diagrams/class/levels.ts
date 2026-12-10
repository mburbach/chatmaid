// ============================================================================
// Class diagram levels
//
// Assigns each class a level (row) by topological sort over the directed
// relationships. Level 0 is the top row.
// ============================================================================

import type { ClassDiagram } from './types.js'

/**
 * Assign levels: topological sort based on directed relationships.
 * All relationship types place "from" above "to" in the layout, matching
 * ELK's layered algorithm and the official mermaid.com renderer behavior.
 * For "Animal <|-- Dog": from="Animal", to="Dog" → Animal above Dog.
 *
 * Every relationship type (including association and dependency) forces nodes
 * to different levels. Same-row routing for mixed diagrams causes collisions:
 * detour lines overlap with cross-level routing, and labels overwrite box borders.
 */
export function assignLevels(diagram: ClassDiagram): Map<string, number> {
  const { parents, children } = buildParentChildMaps(diagram)
  removeBackEdges(diagram, parents, children)
  const level = propagateLevels(diagram, parents, children)

  // Assign remaining (unconnected) classes to level 0
  for (const cls of diagram.classes) {
    if (!level.has(cls.id)) level.set(cls.id, 0)
  }
  return level
}

interface ParentChildMaps {
  /** child → set of parent IDs */
  parents: Map<string, Set<string>>
  /** parent → set of child IDs */
  children: Map<string, Set<string>>
}

function buildParentChildMaps(diagram: ClassDiagram): ParentChildMaps {
  const parents = new Map<string, Set<string>>()
  const children = new Map<string, Set<string>>()

  for (const rel of diagram.relationships) {
    // For inheritance/realization, the marker (hollow triangle) points to the parent.
    // - `Animal <|-- Dog` (markerAt='from'): Animal is parent, Dog is child
    // - `Bird ..|> Flyable` (markerAt='to'): Flyable is parent, Bird is child
    // For other relationships, use the default from→to direction.
    // The renderer has already turned `Animal <|-- Dog` into `Dog --|> Animal` (write-toward-marker.ts),
    // the 'from' case remains for lines with a marker at both ends.
    const isHierarchical = rel.type === 'inheritance' || rel.type === 'realization'
    const parentId = isHierarchical && rel.markerAt === 'to' ? rel.to : rel.from
    const childId = isHierarchical && rel.markerAt === 'to' ? rel.from : rel.to

    if (!parents.has(childId)) parents.set(childId, new Set())
    parents.get(childId)!.add(parentId)
    if (!children.has(parentId)) children.set(parentId, new Set())
    children.get(parentId)!.add(childId)
  }
  return { parents, children }
}

/**
 * Drop the edges that close a cycle, found by a depth-first search from the
 * roots in source order. Without it a pair of boxes that point at each other
 * would push one another down. A cycle that no root reaches gets its first box
 * in source order as root: the search continues from the boxes left over, and
 * the edge back into that box is dropped, so the box has no parent left.
 * A component of just two boxes pointing at each other is left alone.
 */
function removeBackEdges(diagram: ClassDiagram, parents: Map<string, Set<string>>, children: Map<string, Set<string>>): void {
  const done = new Set<string>()
  const onPath = new Set<string>()
  const visit = (id: string): void => {
    onPath.add(id)
    for (const childId of [...(children.get(id) ?? [])]) {
      if (onPath.has(childId)) {
        children.get(id)!.delete(childId)
        parents.get(childId)!.delete(id)
      }
      else if (!done.has(childId)) visit(childId)
    }
    onPath.delete(id)
    done.add(id)
  }
  for (const cls of diagram.classes) {
    if ((parents.get(cls.id)?.size ?? 0) === 0 && !done.has(cls.id)) visit(cls.id)
  }
  // Boxes no root reaches lie on or behind a rootless cycle. A mutual pair
  // alone stays side by side on one level.
  for (const cls of diagram.classes) {
    if (!done.has(cls.id) && componentSize(cls.id, parents, children) !== 2) visit(cls.id)
  }
}

/** Number of boxes connected to `start` by relationships in either direction. */
function componentSize(start: string, parents: Map<string, Set<string>>, children: Map<string, Set<string>>): number {
  const seen = new Set([start])
  const stack = [start]
  while (stack.length > 0) {
    const id = stack.pop()!
    for (const next of [...(parents.get(id) ?? []), ...(children.get(id) ?? [])]) {
      if (!seen.has(next)) {
        seen.add(next)
        stack.push(next)
      }
    }
  }
  return seen.size
}

/**
 * BFS from roots (classes that have no parents) to assign levels.
 * Cap at classes.length - 1 to prevent infinite loops on cyclic graphs
 * (e.g. View --> Model and Model ..> View would otherwise push levels
 * upward forever). In a DAG the longest path has at most N-1 edges.
 */
function propagateLevels(
  diagram: ClassDiagram,
  parents: Map<string, Set<string>>,
  children: Map<string, Set<string>>,
): Map<string, number> {
  const level = new Map<string, number>()
  const roots = diagram.classes.filter(c => !parents.has(c.id) || parents.get(c.id)!.size === 0)
  const queue: string[] = roots.map(c => c.id)
  for (const id of queue) level.set(id, 0)

  const levelCap = diagram.classes.length - 1
  let qi = 0
  while (qi < queue.length) {
    const id = queue[qi++]!
    const childSet = children.get(id)
    if (!childSet) continue
    for (const childId of childSet) {
      const newLevel = (level.get(id) ?? 0) + 1
      if (newLevel > levelCap) continue // cycle detected — skip to prevent infinite loop
      if (!level.has(childId) || level.get(childId)! < newLevel) {
        level.set(childId, newLevel)
        queue.push(childId)
      }
    }
  }
  return level
}
