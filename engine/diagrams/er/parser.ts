import type { ErDiagram, ErEntity, ErAttribute, ErRelationship, Cardinality } from './types.js'
import { markdownLabel } from '../../core/markdown-label.js'
import { normalizeBrTags } from '../../core/multiline-draw.js'
import { runHandlers, type LineHandler } from '../../core/line-handlers.js'

// ============================================================================
// ER diagram parser
//
// Parses Mermaid erDiagram syntax into an ErDiagram structure.
//
// Supported syntax:
//   CUSTOMER ||--o{ ORDER : places
//   CUSTOMER {
//     string name PK
//     int age
//     string email UK "user email"
//   }
//
// Cardinality notation:
//   ||  exactly one
//   o|  zero or one (also |o)
//   }|  one or more (also |{)
//   o{  zero or more (also {o)
//
// Line style:
//   --  identifying (solid line)
//   ..  non-identifying (dashed line)
//
// Word form: CAR 1 to zero or more DRIVER : allows
//   `to` is identifying, `optionally to` non-identifying.
// ============================================================================

/** State of the line-by-line parse. */
interface ErParseContext {
  diagram: ErDiagram
  /** Entities by ID for deduplication. */
  entityMap: Map<string, ErEntity>
  /** The entity whose body (`{ ... }`) is being parsed. */
  currentEntity: ErEntity | null
}

/**
 * Parse a Mermaid ER diagram.
 * Expects the first line to be "erDiagram".
 */
export function parseErDiagram(lines: string[]): ErDiagram {
  const ctx: ErParseContext = {
    diagram: { entities: [], relationships: [] },
    entityMap: new Map(),
    currentEntity: null,
  }

  for (let i = 1; i < lines.length; i++) {
    runHandlers(LINE_HANDLERS, lines[i]!, ctx)
  }

  ctx.diagram.entities = [...ctx.entityMap.values()]
  return ctx.diagram
}

/** Order matters: inside an entity body every line belongs to the body. */
const LINE_HANDLERS: LineHandler<ErParseContext>[] = [
  handleEntityBody,
  handleEntityStart,
  handleRelationship,
]

/** Inside an entity body: `}` closes it, any other line is an attribute. */
function handleEntityBody(line: string, ctx: ErParseContext): boolean {
  if (!ctx.currentEntity) return false
  if (line === '}') {
    ctx.currentEntity = null
    return true
  }

  // Attribute line: type name [PK|FK|UK] ["comment"]
  const attr = parseAttribute(line)
  if (attr) {
    ctx.currentEntity.attributes.push(attr)
  }
  return true
}

/** Entity block start: `ENTITY_NAME {` */
function handleEntityStart(line: string, ctx: ErParseContext): boolean {
  const match = line.match(/^(\S+)\s*\{$/)
  if (!match) return false
  ctx.currentEntity = ensureEntity(ctx.entityMap, match[1]!)
  return true
}

/** Relationship: `ENTITY1 cardinality1--cardinality2 ENTITY2 : label` */
function handleRelationship(line: string, ctx: ErParseContext): boolean {
  const rel = parseRelationshipLine(line)
  if (!rel) return false
  // Ensure both entities exist
  ensureEntity(ctx.entityMap, rel.entity1)
  ensureEntity(ctx.entityMap, rel.entity2)
  ctx.diagram.relationships.push(rel)
  return true
}

/** Ensure an entity exists in the map */
function ensureEntity(entityMap: Map<string, ErEntity>, id: string): ErEntity {
  let entity = entityMap.get(id)
  if (!entity) {
    entity = { id, label: id, attributes: [] }
    entityMap.set(id, entity)
  }
  return entity
}

/** Parse an attribute line inside an entity block */
function parseAttribute(line: string): ErAttribute | null {
  // Format: type name [PK|FK|UK [...]] ["comment"]
  const match = line.match(/^(\S+)\s+(\S+)(?:\s+(.+))?$/)
  if (!match) return null

  const type = match[1]!
  const name = match[2]!
  const rest = match[3]?.trim() ?? ''

  // Extract key constraints (PK, FK, UK) and optional comment
  const keys: ErAttribute['keys'] = []
  let comment: string | undefined

  // Extract quoted comment first (supports <br> tags)
  const commentMatch = rest.match(/"([^"]*)"/)
  if (commentMatch) {
    comment = normalizeBrTags(commentMatch[1]!)
  }

  // Extract key constraints
  const restWithoutComment = rest.replace(/"[^"]*"/, '').trim()
  for (const part of restWithoutComment.split(/\s+/)) {
    const upper = part.toUpperCase()
    if (upper === 'PK' || upper === 'FK' || upper === 'UK') {
      keys.push(upper as 'PK' | 'FK' | 'UK')
    }
  }

  return { type, name, keys, comment }
}

/** The pieces of a relationship line before the cardinalities are resolved. */
interface RelationshipParts {
  entity1: string
  entity2: string
  cardinality1: Cardinality | null
  cardinality2: Cardinality | null
  identifying: boolean
  rawLabel: string
}

/** Cardinality words of the Mermaid syntax, the same on both sides (exported for the syntax hints in hooks/syntax). */
export const WORD_CARDINALITIES: Record<string, Cardinality> = {
  'only one': 'one',
  '1': 'one',
  'zero or one': 'zero-one',
  'one or zero': 'zero-one',
  'one or more': 'many',
  'one or many': 'many',
  'many(1)': 'many',
  '1+': 'many',
  'zero or more': 'zero-many',
  'zero or many': 'zero-many',
  'many(0)': 'zero-many',
  '0+': 'zero-many',
}

/** Longest words first, so `one or more` is not cut short by a shorter word. */
const CARDINALITY_WORD_PATTERN = Object.keys(WORD_CARDINALITIES)
  .sort((a, b) => b.length - a.length)
  .map(word => word.replace(/[()+]/g, '\\$&'))
  .join('|')

/** `ENTITY1 <word> to|optionally to <word> ENTITY2 : label` */
const WORD_RELATIONSHIP = new RegExp(
  `^(\\S+)\\s+(${CARDINALITY_WORD_PATTERN})\\s+(optionally to|to)\\s+(${CARDINALITY_WORD_PATTERN})\\s+(\\S+)\\s*:\\s*(.+)$`,
  'i'
)

/** `ENTITY1 ||--o{ ENTITY2 : label` */
const SYMBOL_RELATIONSHIP = /^(\S+)\s+([|o}{]+)(--|\.\.)([|o}{]+)\s+(\S+)\s*:\s*(.+)$/

/** Parse a relationship line in symbol form (`||--o{`) or word form (`one to many`). */
function parseRelationshipLine(line: string): ErRelationship | null {
  const parts = matchSymbolForm(line) ?? matchWordForm(line)
  if (!parts || !parts.cardinality1 || !parts.cardinality2) return null
  const { entity1, entity2, cardinality1, cardinality2, identifying } = parts
  // Strip surrounding quotes if present, then normalize br tags
  const label = markdownLabel(parts.rawLabel.trim().replace(/^["']|["']$/g, ''))
  return { entity1, entity2, cardinality1, cardinality2, label, identifying }
}

/** Cardinality symbols on each side of the line style: `--` identifying, `..` non-identifying. */
function matchSymbolForm(line: string): RelationshipParts | null {
  const match = line.match(SYMBOL_RELATIONSHIP)
  if (!match) return null
  return {
    entity1: match[1]!,
    entity2: match[5]!,
    cardinality1: parseCardinality(match[2]!),
    cardinality2: parseCardinality(match[4]!),
    identifying: match[3] === '--',
    rawLabel: match[6]!,
  }
}

/** Cardinality words joined by `to` (identifying) or `optionally to` (non-identifying). */
function matchWordForm(line: string): RelationshipParts | null {
  const match = line.match(WORD_RELATIONSHIP)
  if (!match) return null
  return {
    entity1: match[1]!,
    entity2: match[5]!,
    cardinality1: WORD_CARDINALITIES[match[2]!.toLowerCase()] ?? null,
    cardinality2: WORD_CARDINALITIES[match[4]!.toLowerCase()] ?? null,
    identifying: match[3]!.toLowerCase() === 'to',
    rawLabel: match[6]!,
  }
}

/** Parse a cardinality notation string into a Cardinality type */
function parseCardinality(str: string): Cardinality | null {
  // Normalize: sort the characters to handle both orders (e.g., |o and o|)
  const sorted = str.split('').sort().join('')

  // Exact one: || → sorted "||"
  if (sorted === '||') return 'one'
  // Zero or one: o| or |o → sorted "o|" (o=111 < |=124 in char codes)
  if (sorted === 'o|') return 'zero-one'
  // One or more: }| or |{ → sorted "|}" or "{|"
  if (sorted === '|}' || sorted === '{|') return 'many'
  // Zero or more: o{ or {o → sorted "{o" or "o{"
  // Also }o (left side), sorted "o}". A relationship like `A }o--o| B` must
  // not be dropped silently.
  if (sorted === '{o' || sorted === 'o{' || sorted === 'o}') return 'zero-many'

  return null
}
