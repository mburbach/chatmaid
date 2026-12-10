import type { MermaidGraph } from './types.js'
import type { AsciiNote, AsciiNode, AsciiSubgraph, LayoutConfig } from './graph-types.js'
import { clip } from '../../core/clip.js'

// ============================================================================
// Notes beside states — from the parsed graph to the layout
// ============================================================================

/**
 * The notes of the parsed graph with their state resolved: a state with a box
 * or a composite state (its frame). A note whose target is neither is left out
 * and the caller is told. RL is laid out as LR and mirrored afterwards, so a
 * note that belongs on the right is laid out on the left.
 */
export function convertNotes(
  parsed: MermaidGraph,
  nodeMap: Map<string, AsciiNode>,
  subgraphs: AsciiSubgraph[],
  config: LayoutConfig,
): AsciiNote[] {
  const mirrored = parsed.direction === 'RL'
  const notes: AsciiNote[] = []
  for (const note of parsed.notes) {
    const anchor = nodeMap.get(note.target) ?? subgraphs.find(sg => sg.id === note.target)
    if (!anchor) {
      config.onWarning?.(`The note on "${clip(note.target)}" is not drawn: there is no state "${clip(note.target)}".`)
      continue
    }
    const side = mirrored ? (note.side === 'left' ? 'right' : 'left') : note.side
    notes.push({ anchor, side, lines: note.lines })
  }
  return notes
}
