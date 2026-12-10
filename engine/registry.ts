// Every kind of diagram the engine draws. This is the only place that knows
// them: the mod detects the kind here, the engine draws with it.
//
// A new kind: a folder under diagrams/ whose render.ts exports a DiagramType,
// and one line in DIAGRAMS.

import { classType } from './diagrams/class/render.js'
import { erType } from './diagrams/er/render.js'
import { flowchartType, stateType } from './diagrams/flowchart/render.js'
import { sequenceType } from './diagrams/sequence/render.js'
import { xychartType } from './diagrams/xychart/render.js'
import { timelineType } from './diagrams/timeline/render.js'
import { gitGraphType } from './diagrams/gitgraph/render.js'
import { ganttType } from './diagrams/gantt/render.js'
import { mindmapType } from './diagrams/mindmap/render.js'
import { pieType } from './diagrams/pie/render.js'

export const DIAGRAMS = [flowchartType, stateType, sequenceType, classType, erType, xychartType, timelineType, gitGraphType, ganttType, mindmapType, pieType] as const

export type Diagram = (typeof DIAGRAMS)[number]
export type DiagramKind = Diagram['kind']

/** The header keywords of all kinds, for messages. */
export const SUPPORTED_NAMES = DIAGRAMS.map(diagram => diagram.name).join(', ')

/** The kind of a diagram by its first line, undefined if no kind matches. */
export function detectDiagram(text: string): Diagram | undefined {
  const head = text.split('\n')[0]?.trim() ?? ''
  return DIAGRAMS.find(diagram => diagram.header.test(head))
}
