import type { ClassDiagram, ClassNode, ClassRelationship, RelationshipType, ClassNamespace } from './types.js'
import { markdownLabel } from '../../core/markdown-label.js'
import { normalizeBrTags } from '../../core/multiline-draw.js'
import { runHandlers, type LineHandler } from '../../core/line-handlers.js'
import { parseMember, type ParsedMember } from './parse-member.js'

// ============================================================================
// Class diagram parser
//
// Parses Mermaid classDiagram syntax into a ClassDiagram structure.
//
// Supported syntax:
//   class Animal { +String name; +eat() void }
//   class Shape { <<abstract>> }
//   Animal <|-- Dog           (inheritance)
//   Car *-- Engine            (composition)
//   Car o-- Wheel             (aggregation)
//   A --> B                   (association)
//   A ..> B                   (dependency)
//   A ..|> B                  (realization)
//   A <|--|> B, A <--> B      (a marker at both ends)
//   A "1" --> "*" B : label   (with cardinality + label)
//   Animal : +String name     (inline attribute)
//   namespace MyNamespace { class A { } }
// ============================================================================

/** The diagram being built plus the state that spans several lines. */
interface ClassParseContext {
  diagram: ClassDiagram
  // Track classes by ID for deduplication
  classMap: Map<string, ClassNode>
  // Track namespace nesting
  currentNamespace: ClassNamespace | null
  // Track class body parsing
  currentClass: ClassNode | null
  braceDepth: number
}

/**
 * Parse a Mermaid class diagram.
 * Expects the first line to be "classDiagram".
 */
export function parseClassDiagram(lines: string[]): ClassDiagram {
  const ctx: ClassParseContext = {
    diagram: { classes: [], relationships: [], namespaces: [] },
    classMap: new Map(),
    currentNamespace: null,
    currentClass: null,
    braceDepth: 0,
  }

  // Line 0 is the "classDiagram" header
  for (let i = 1; i < lines.length; i++) {
    runHandlers(CLASS_LINE_HANDLERS, lines[i]!, ctx)
  }

  ctx.diagram.classes = [...ctx.classMap.values()]
  return ctx.diagram
}

/** Order matters: the first handler that recognises the line wins. */
const CLASS_LINE_HANDLERS: LineHandler<ClassParseContext>[] = [
  handleClassBodyEnd,
  handleClassBodyAnnotation,
  handleClassBodyMember,
  handleNamespaceStart,
  handleNamespaceEnd,
  handleClassBlockStart,
  handleStandaloneClass,
  handleInlineAnnotation,
  handleInlineMember,
  handleRelationship,
  handleBareClass,
]

/** Matches a relationship arrow inside an inline attribute line (`A : B --> C` is not an attribute) */
const INLINE_ARROW_REGEX = /<\|--|--|\*--|o--|-->|\.\.>|\.\.\|>/

/** The class whose body is open, or null outside a class body */
function currentBodyClass(ctx: ClassParseContext): ClassNode | null {
  return ctx.braceDepth > 0 ? ctx.currentClass : null
}

/** `}` closes the class body */
function handleClassBodyEnd(line: string, ctx: ClassParseContext): boolean {
  if (!currentBodyClass(ctx) || line !== '}') return false
  ctx.braceDepth--
  if (ctx.braceDepth === 0) {
    ctx.currentClass = null
  }
  return true
}

/** `<<interface>>` inside a class body */
function handleClassBodyAnnotation(line: string, ctx: ClassParseContext): boolean {
  const cls = currentBodyClass(ctx)
  const match = line.match(/^<<(\w+)>>$/)
  if (!cls || !match) return false
  cls.annotation = match[1]!
  return true
}

/** Any other line inside a class body is a member (unparseable lines are ignored) */
function handleClassBodyMember(line: string, ctx: ClassParseContext): boolean {
  const cls = currentBodyClass(ctx)
  if (!cls) return false
  addMemberFromLine(cls, line)
  return true
}

/** `namespace Name {` */
function handleNamespaceStart(line: string, ctx: ClassParseContext): boolean {
  const match = line.match(/^namespace\s+(\S+)\s*\{$/)
  if (!match) return false
  ctx.currentNamespace = { name: match[1]!, classIds: [] }
  return true
}

/** `}` closing a namespace (a `}` outside both a class body and a namespace is ignored) */
function handleNamespaceEnd(line: string, ctx: ClassParseContext): boolean {
  if (line !== '}' || !ctx.currentNamespace) return false
  ctx.diagram.namespaces.push(ctx.currentNamespace)
  ctx.currentNamespace = null
  return true
}

/** `class ClassName {` or `class ClassName~T~ {` */
function handleClassBlockStart(line: string, ctx: ClassParseContext): boolean {
  const match = line.match(/^class\s+(\S+?)(?:\s*~(\w+)~)?\s*\{$/)
  if (!match) return false
  ctx.currentClass = declareClass(ctx, match[1]!, match[2])
  ctx.braceDepth = 1
  return true
}

/** `class ClassName` or `class ClassName~T~` without a body */
function handleStandaloneClass(line: string, ctx: ClassParseContext): boolean {
  const match = line.match(/^class\s+(\S+?)(?:\s*~(\w+)~)?\s*$/)
  if (!match) return false
  declareClass(ctx, match[1]!, match[2])
  return true
}

/** `class ClassName { <<interface>> }` (single line) */
function handleInlineAnnotation(line: string, ctx: ClassParseContext): boolean {
  const match = line.match(/^class\s+(\S+?)\s*\{\s*<<(\w+)>>\s*\}$/)
  if (!match) return false
  ensureClass(ctx.classMap, match[1]!).annotation = match[2]!
  return true
}

/** `ClassName : +String name` */
function handleInlineMember(line: string, ctx: ClassParseContext): boolean {
  const match = line.match(/^(\S+?)\s*:\s*(.+)$/)
  // Relationship lines also have a colon (before the label); let them fall through
  if (!match || INLINE_ARROW_REGEX.test(match[2]!)) return false
  addMemberFromLine(ensureClass(ctx.classMap, match[1]!), match[2]!)
  return true
}

/** `[FROM] ["card"] ARROW ["card"] [TO] [: label]` */
function handleRelationship(line: string, ctx: ClassParseContext): boolean {
  const rel = parseRelationship(line)
  if (!rel) return false
  // Ensure both classes exist
  ensureClass(ctx.classMap, rel.from)
  ensureClass(ctx.classMap, rel.to)
  ctx.diagram.relationships.push(rel)
  return true
}

/** Keywords that may stand alone on a line: they are no class names. */
const LONE_KEYWORDS = new Set(['end', 'direction', 'note', 'namespace', 'class', 'classDiagram', 'classDiagram-v2', 'style', 'link', 'click', 'callback', 'cssClass'])

/** `ClassName` alone on a line, a class without `class` and without a body */
function handleBareClass(line: string, ctx: ClassParseContext): boolean {
  const match = line.match(/^([A-Za-z_][\w.-]*)(?:~(\w+)~)?$/)
  if (!match || LONE_KEYWORDS.has(match[1]!)) return false
  declareClass(ctx, match[1]!, match[2])
  return true
}

/** Register a class declared with `class`, including its generic label and namespace membership */
function declareClass(ctx: ClassParseContext, id: string, generic: string | undefined): ClassNode {
  const cls = ensureClass(ctx.classMap, id)
  if (generic) {
    cls.label = `${id}<${generic}>`
  }
  if (ctx.currentNamespace) {
    ctx.currentNamespace.classIds.push(id)
  }
  return cls
}

/** Parse a member line and add it to the class as attribute or method */
function addMemberFromLine(cls: ClassNode, text: string): void {
  const parsed: ParsedMember | null = parseMember(text)
  if (!parsed) return
  if (parsed.isMethod) {
    cls.methods.push(parsed.member)
  } else {
    cls.attributes.push(parsed.member)
  }
}

/** Ensure a class exists in the map, creating a default if needed */
function ensureClass(classMap: Map<string, ClassNode>, id: string): ClassNode {
  let cls = classMap.get(id)
  if (!cls) {
    cls = { id, label: id, attributes: [], methods: [] }
    classMap.set(id, cls)
  }
  return cls
}

/** Parse a relationship line into a ClassRelationship (exported for the syntax hints in hooks/syntax) */
export function parseRelationship(line: string): ClassRelationship | null {
  // Pattern: FROM ["card"] ARROW ["card"] TO [: label]
  // The arrow is any non-blank token here; parseArrow decides whether it is one.
  const match = line.match(/^(\S+?)\s+(?:"([^"]*?)"\s+)?(\S+)\s+(?:"([^"]*?)"\s+)?(\S+?)(?:\s*:\s*(.+))?$/)
  if (!match) return null

  const arrow = parseArrow(match[3]!)
  if (!arrow) return null

  const rawFromCardinality = match[2]
  const rawToCardinality = match[4]
  const rawLabel = match[6]?.trim()
  return {
    from: match[1]!,
    to: match[5]!,
    ...arrow,
    label: rawLabel ? markdownLabel(rawLabel) : undefined,
    fromCardinality: rawFromCardinality ? normalizeBrTags(rawFromCardinality) : undefined,
    toCardinality: rawToCardinality ? normalizeBrTags(rawToCardinality) : undefined,
  }
}

/** The marker shape of each arrow end token, before the line style decides between solid and dashed. */
type EndShape = 'triangle' | 'composition' | 'aggregation' | 'arrow'

const FROM_END_SHAPES: Record<string, EndShape> = { '<|': 'triangle', '*': 'composition', 'o': 'aggregation', '<': 'arrow' }
const TO_END_SHAPES: Record<string, EndShape> = { '|>': 'triangle', '*': 'composition', 'o': 'aggregation', '>': 'arrow' }

/** Marker type of a shape: triangles and arrows change their name on a dashed line. */
const SHAPE_TYPES: Record<EndShape, { solid: RelationshipType; dashed: RelationshipType }> = {
  triangle: { solid: 'inheritance', dashed: 'realization' },
  composition: { solid: 'composition', dashed: 'composition' },
  aggregation: { solid: 'aggregation', dashed: 'aggregation' },
  arrow: { solid: 'association', dashed: 'dependency' },
}

/** `[FROM-END] LINE [TO-END]`: `<|--`, `..>`, `*--*`, `<|..|>`, plain `--`. */
const ARROW_TOKEN = /^(<\||\*|o|<)?(--|\.\.)(\|>|\*|o|>)?$/

/** What an arrow token says about a relationship: its marker types, their ends and the line style. */
type ParsedArrow = Pick<ClassRelationship, 'type' | 'markerAt' | 'farType' | 'dashed'>

/**
 * Map arrow syntax to relationship type, marker placement and line style.
 * A marker on the left of the line (`<|--`, `*--`, `o--`, `<--`) sits at the 'from' end,
 * one on the right (`..|>`, `-->`, `--*`, `--o`) at the 'to' end. With a marker on each
 * side, the 'from' marker is the primary one and the 'to' marker is `farType`.
 */
function parseArrow(arrow: string): ParsedArrow | null {
  const match = arrow.match(ARROW_TOKEN)
  if (!match) return null
  const dashed = match[2] === '..'
  const typeOf = (shape: EndShape) => SHAPE_TYPES[shape][dashed ? 'dashed' : 'solid']
  const fromShape = match[1] ? FROM_END_SHAPES[match[1]] : undefined
  const toShape = match[3] ? TO_END_SHAPES[match[3]] : undefined
  if (fromShape && toShape) return { type: typeOf(fromShape), markerAt: 'from', farType: typeOf(toShape), dashed }
  if (fromShape) return { type: typeOf(fromShape), markerAt: 'from', dashed }
  if (toShape) return { type: typeOf(toShape), markerAt: 'to', dashed }
  // A bare `--` is an undirected line, drawn like an association; a bare `..` is not drawn
  return dashed ? null : { type: 'association', markerAt: 'to', dashed }
}
