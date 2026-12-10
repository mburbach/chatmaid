// ============================================================================
// Config values — typed reading of one diagram's settings
//
// A diagram type takes its section of the configuration (e.g. `gitGraph`) and
// reads each setting with the type it expects. A value of the wrong type is
// reported and the default is used.
// ============================================================================

import type { DiagramConfig } from './directives.js'
import { clip } from './clip.js'

export type Warn = (message: string) => void

/** The settings under `key`, empty if missing or not a map. */
export function section(config: DiagramConfig | undefined, key: string, warn?: Warn): DiagramConfig {
  const value = config?.[key]
  if (value === undefined) return {}
  if (typeof value === 'object' && value !== null && !Array.isArray(value)) return value as DiagramConfig
  warn?.(`Setting "${clip(key)}" must be a group of settings, the defaults are used`)
  return {}
}

const TYPE_NAMES = { string: 'text', number: 'number', boolean: 'true or false' } as const

/** The setting if it has the type, else the default (with a warning when it was set). */
export function setting<K extends keyof typeof TYPE_NAMES>(
  values: DiagramConfig,
  name: string,
  type: K,
  fallback: K extends 'string' ? string : K extends 'number' ? number : boolean,
  warn?: Warn,
): typeof fallback {
  const value = values[name]
  if (value === undefined) return fallback
  if (type === 'string' && value === '') {
    warn?.(`Setting "${clip(name)}" must not be empty, the default is used`)
    return fallback
  }
  if (typeof value === type) return value as typeof fallback
  warn?.(`Setting "${clip(name)}" must be ${TYPE_NAMES[type]}, the default is used`)
  return fallback
}
