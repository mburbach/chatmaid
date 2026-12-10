import type { Elements, RenderSurface } from 'claude-code'

import { styleFor, type Scheme } from './colors.js'
import type { Segment } from './roles.js'

type Ui = Elements[RenderSurface]

/** Draws colored rows without wrapping: wrapped rows break the picture. */
export function drawRows({ Box, Text }: Ui, rows: Segment[][], scheme: Scheme | undefined) {
  return (
    <Box flexDirection="column">
      {rows.map((row, y) => (
        <Text key={String(y)} wrap="truncate-end">
          {row.length === 0
            ? ' '
            : row.map((seg, x) => (
                <Text key={String(x)} {...styleFor(seg.role, scheme)}>
                  {seg.text}
                </Text>
              ))}
        </Text>
      ))}
    </Box>
  )
}

/** Draws plain text as code without wrapping, for outputs without remembered colors. */
export function drawPlain({ Code }: Ui, text: string) {
  return <Code source={text} wrap="truncate-end" />
}
