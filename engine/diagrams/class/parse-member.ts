import type { ClassMember } from './types.js'

// ============================================================================
// Class member parser
//
// Parses one attribute or method line of a class body, e.g.
//   +String name        (attribute)
//   -eat(food) void     (method)
// ============================================================================

type Visibility = ClassMember['visibility']

/** A parsed member line; `isMethod` tells attributes and methods apart. */
export interface ParsedMember {
  member: ClassMember
  isMethod: boolean
}

/** `name(params) type`: the parentheses mark a method */
const METHOD_REGEX = /^(.+?)\(([^)]*)\)(?:\s*(.+))?$/

/** Parse a class member line (attribute or method) */
export function parseMember(line: string): ParsedMember | null {
  const trimmed = line.trim().replace(/;$/, '')
  if (!trimmed) return null

  const { visibility, rest } = splitVisibility(trimmed)
  const methodMatch = rest.match(METHOD_REGEX)
  return methodMatch
    ? parseMethod(methodMatch, rest, visibility)
    : parseAttribute(rest, visibility)
}

/** Split the leading visibility marker (`+`, `-`, `#`, `~`) off a member line */
function splitVisibility(text: string): { visibility: Visibility; rest: string } {
  if (!/^[+\-#~]/.test(text)) return { visibility: '', rest: text }
  return { visibility: text[0] as Visibility, rest: text.slice(1).trim() }
}

/** Build a method member from the METHOD_REGEX match; `rest` is the text after the visibility marker */
function parseMethod(match: RegExpMatchArray, rest: string, visibility: Visibility): ParsedMember {
  const rawName = match[1]!.trim()
  const params = match[2]?.trim() || undefined // Store the parameter string
  const type = match[3]?.trim()
  // Check for static ($) or abstract (*) markers
  const isStatic = rawName.endsWith('$') || rest.includes('$')
  const isAbstract = rawName.endsWith('*') || rest.includes('*')
  return {
    member: {
      visibility,
      name: rawName.replace(/[$*]$/, ''),
      type: type || undefined,
      isStatic,
      isAbstract,
      isMethod: true,
      params,
    },
    isMethod: true,
  }
}

/** Build an attribute member from `Type name`, `name Type` or a bare `name` */
function parseAttribute(rest: string, visibility: Visibility): ParsedMember {
  const parts = rest.split(/\s+/)
  let rawName: string
  let type: string | undefined
  if (parts.length >= 2) {
    // "Type name" pattern; the name may contain spaces
    type = parts[0]
    rawName = parts.slice(1).join(' ')
  } else {
    rawName = parts[0] ?? rest
  }

  return {
    member: {
      visibility,
      name: rawName.replace(/[$*]$/, ''),
      type: type || undefined,
      isStatic: rawName.endsWith('$'),
      isAbstract: rawName.endsWith('*'),
      isMethod: false,
    },
    isMethod: false,
  }
}
