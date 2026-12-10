// BT is laid out as TD and the finished canvas is flipped, which also turns
// the lines of every multi-line text upside down. Writing the lines in
// reverse order beforehand makes the flip put them back in reading order.

import type { MermaidGraph } from './types.js'

function reverseLines(text: string): string {
  return text.split('\n').reverse().join('\n')
}

/** A copy of the graph whose node, edge and note texts have their lines in reverse order. */
export function withReversedLabelLines(graph: MermaidGraph): MermaidGraph {
  const nodes = new Map([...graph.nodes].map(([id, node]) => [id, { ...node, label: reverseLines(node.label) }]))
  const edges = graph.edges.map(edge => (edge.label === undefined ? edge : { ...edge, label: reverseLines(edge.label) }))
  // The flip also reverses the order of the notes stacked beside a state
  const notes = graph.notes.map(note => ({ ...note, lines: [...note.lines].reverse() })).reverse()
  return { ...graph, nodes, edges, notes }
}
