// ============================================================================
// The engine's result: rows of segments, each with the role of its characters.
// ============================================================================

/**
 * What a character in the picture is. `block-<n>` is the frame and title of
 * a block in a sequence diagram (alt, loop …) with its color slot,
 * `divider-<n>` a divider (else, and) of that block, `series-<n>` a data
 * series in an xychart. `plain` is whitespace and characters without a role.
 */
export type Role =
  | 'plain'
  | 'text'      // Node labels, edge labels
  | 'border'    // Node box borders, subgraph borders
  | 'line'      // Edge lines (paths between nodes)
  | 'arrow'     // Arrowheads (▲▼◄► or ^v<>)
  | 'corner'    // Corner characters at path bends
  | 'junction'  // Junction characters (┬┴├┤ where edges meet boxes)
  | `block-${number}`
  | `divider-${number}`
  | `series-${number}`

/** A run of characters with the same role. */
export type Segment = { text: string; role: Role }

/** One entry per row. */
export type Picture = Segment[][]
