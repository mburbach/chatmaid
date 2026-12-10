// ============================================================================
// Class diagram box text
//
// The text of one class box, split into its sections: header, attributes,
// methods. Layout measures these lines and drawing prints them.
// ============================================================================

import type { ClassNode, ClassMember } from './types.js'
import { splitLines } from '../../core/multiline-draw.js'

/** Format a class member as a display string: visibility + name + optional type */
function formatMember(m: ClassMember): string {
  const vis = m.visibility || ''
  // Methods are shown as in Mermaid, with parentheses and parameters:
  // "+walk(km) void" instead of "+walk: void".
  if (m.isMethod) {
    const returns = m.type ? ` ${m.type}` : ''
    return `${vis}${m.name}(${m.params ?? ''})${returns}`
  }
  const type = m.type ? `: ${m.type}` : ''
  return `${vis}${m.name}${type}`
}

/** Build the text sections for a class box: [header], [attributes], [methods] */
export function buildClassSections(cls: ClassNode): string[][] {
  // Header section: optional annotation + class name (may be multi-line)
  const header: string[] = []
  if (cls.annotation) header.push(`<<${cls.annotation}>>`)
  header.push(...splitLines(cls.label))

  const attrs = cls.attributes.map(formatMember)
  const methods = cls.methods.map(formatMember)

  // No attrs and no methods: header only (1-section box)
  if (attrs.length === 0 && methods.length === 0) return [header]
  // No methods: header + attrs (2-section box)
  if (methods.length === 0) return [header, attrs]
  // Full 3-section box
  return [header, attrs, methods]
}

/** Pad the header lines, centred, to `textWidth` columns, so the box gets that wide. */
export function widenHeader(sections: string[][], textWidth: number): string[][] {
  const [header, ...rest] = sections
  const centred = header!.map(line => {
    const left = Math.floor((textWidth - line.length) / 2)
    return ' '.repeat(left) + line + ' '.repeat(textWidth - line.length - left)
  })
  return [centred, ...rest]
}
