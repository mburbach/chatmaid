// Shortens input text that goes into a message, so a warning cannot carry a
// whole foreign line.

export const MAX_QUOTED = 60

export function clip(text: string, max = MAX_QUOTED): string {
  const t = text.trim()
  return t.length > max ? `${t.slice(0, max - 3)}...` : t
}
