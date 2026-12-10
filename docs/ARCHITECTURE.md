# Architecture

chatmaid (repository mermaid-for-claude-code) is a Claude Code mod. It draws Mermaid diagrams as text
pictures in the chat, without a browser and without dependencies. The mod runs
inside the Claude Code engine, which has no Node.js; it only talks to the
engine through hooks and the `$` interface.

## Overview

```mermaid
flowchart TD
  register[register.tsx<br>wires hooks] --> tool[show-diagram.ts<br>tool for Claude]
  register --> command[command.ts<br>/mermaid file]
  register --> output[output.ts<br>text and colored rows]
  register --> draw[draw.tsx, colors.ts<br>display in theme colors]
  register --> renderer[render.ts<br>seam to the renderer]
  renderer --> source[source.ts<br>prepare text, detect kind]
  renderer --> syntax[hooks/syntax/<br>hints at syntax errors]
  renderer --> roles[roles.ts<br>row helpers]
  renderer --> engine[engine/index.ts<br>draws the picture]
  engine --> registry[engine/registry.ts<br>detects the kind]
  engine --> diagrams[engine/diagrams/kind<br>parser, layout, draw]
  diagrams --> core[engine/core<br>canvases, picture, types]
```

## How a diagram is drawn

1. Claude calls the tool `show_diagram`, or the user types `/mermaid <file>`.
   `command.ts` takes the Mermaid text out of a `.mmd` file or the first
   Mermaid block of a Markdown file.
2. `render.ts` prepares the text (`source.ts`: code fence, frontmatter,
   comments), checks the diagram kind and calls the engine in `engine/`.
3. The renderer returns the picture as rows of segments, each with the role of
   its characters (label, border, line, arrow, block …). `roles.ts` holds the
   row helpers. The plain text is the segments joined.
4. `hooks/syntax/` looks for common syntax errors: one file per diagram kind,
   entry point `index.ts`. Line numbers are counted over the text from
   `prepare` in `source.ts`. The renderer silently skips
   lines it does not understand, so the hints go below the picture.
5. `output.ts` joins title, picture and hints. Claude gets the plain text. The
   display hook only receives that text too, so `output.ts` remembers the
   colored rows per text (in memory, the newest 50).
6. The render hooks in `register.tsx` draw the remembered rows with
   `draw.tsx`, colored by `colors.ts` with Claude Code theme colors. Without
   remembered rows (after a restart) they show the text as code. Rows never
   wrap, since wrapped rows would break the picture.

## Untrusted input

Diagram text can come from third parties: `show_diagram` may get text taken
from the web, `/mermaid` may read foreign files.

- `hooks/sanitize.ts`: `sanitize()` runs first in `render()` (`hooks/render.ts`).
  CR and CRLF become `\n`, a tab a space, other C0, DEL and C1 controls, bidi
  controls, U+2028 and U+2029 become U+FFFD. Limits: 50 000 characters, 2 000
  per line. Titles, file names and paths use `sanitizeInline()`. Output safety
  net: every picture segment (`sanitizeInline`), hint and error (`stripUnsafe`)
  is cleaned again, because directives decode JSON escapes after `sanitize()`.
- `engine/core/budget.ts`: drawing is synchronous in the Claude Code process and
  cannot be cancelled from outside, so expensive loops call `checkBudget()` (5 s,
  `RenderLimitError`). `render()` starts the budget for the whole work (prepare,
  drawing, syntax check); `render()` never throws, every failure is an error
  message. `checkPictureSize`: at most 1000 columns × 3000 rows
  (`mkCanvas`, gantt layout, finished picture). `checkGridCells`: at most
  250 000 grid cells in the flowchart and state layout. A stack overflow
  becomes a `RenderLimitError` too. Nesting is limited: settings maps at most
  20 levels (`MAX_CONFIG_DEPTH`, deeper parts are left out with a hint),
  subgraphs and composite states at most 30. The flowchart and state parsers
  stop at 5000 edges (`checkEdgeCount`, checked before `&` groups are expanded).
- `engine/core/clip.ts`: every quote of the input in a hint or an error is cut
  to 60 characters (`clip()`, `show()`); `render()` caps each warning at 240
  and all hints together at 5000 characters (`limitHints`, then a line
  `… and N more`).
- `hooks/output.ts`: `framed()` puts a data note in front of the text for
  Claude and the diagram text between `<diagram-data>` and `</diagram-data>`
  (any `<diagram-data>` or `</diagram-data>` inside, also with spaces or
  other case, gets a `‹` of the same width). The hints quote the input, so
  they stand inside the markers too, nothing follows the end marker. Errors
  that quote the input (`quotesInput`) are framed with their own note
  (`framedError`). `unframed()` and `unframedError()` remove it all for the
  plain display, `unframed()` also reads the format of older versions. `/mermaid` wraps its
  output in a code fence longer than any backtick run inside (`wrapOutput`).
  The expanded call line passes `source` and `title` through `stripUnsafe`.

## Reef, the renderer

Reef, the renderer in `engine/`, is our own drawing engine. It started as a copy of
[lukilabs/beautiful-mermaid](https://github.com/lukilabs/beautiful-mermaid)
(MIT). Origin and license are in [engine/ORIGIN.md](../engine/ORIGIN.md),
changes are in the git history. Only `hooks/render.ts` draws with it.
`hooks/source.ts` asks it for the kind of diagram, `hooks/roles.ts` takes
the types of the picture from it.

- `engine/index.ts` is the entry point. `renderMermaid(text, options)` returns
  a `Picture`: rows of segments, each with the role of its characters.
- `engine/registry.ts` is the only place that knows the kinds of diagram. Each
  kind exports a profile `<kind>Type` (kind, header keyword, header pattern and
  `render`). `DIAGRAMS` lists them, `detectDiagram` picks one by the first
  line.
- `engine/core/` holds what all kinds share: the character canvas
  (`canvas.ts`), the line canvas that joins lines and finds room for labels
  (`line-canvas.ts`), boxes with several sections (`multi-box.ts`), multi-line
  labels (`multiline-draw.ts`), the source lines of a diagram
  (`source-lines.ts`), the line-by-line parser helper (`line-handlers.ts`),
  the picture and its roles (`picture.ts`) and the shared types (`types.ts`,
  among them `RenderConfig` and `DiagramType`). Nothing in `core/` imports
  from `diagrams/`.
- `engine/diagrams/<kind>/` holds one kind: `flowchart` (with state diagrams),
  `sequence`, `class`, `er`, `xychart`, `timeline`, `gitgraph`, `gantt`, `mindmap` and `pie`. The usual flow is parser, then
  layout, then draw. `render.ts` of each folder ties the steps together and
  exports the profile. A kind never imports from the folder of another kind,
  what two kinds share belongs in `core/`.
- Frames: a subgraph frame is part of the grid (`frame-grid.ts`). After the
  nodes are placed and the edge tracks added, `insertFrameLines`
  (`grid-frame-lines.ts`) puts a frame line and a padding line before and
  behind the blocks of every subgraph, inner frames inside outer ones; the
  gap between two blocks keeps its whole size. The frame lines are one
  character wide (`grid-frame-sizes.ts`), `frame-boxes.ts` reads the frame
  rectangles off them. The title stands in the top frame line
  (`drawFrameTitle` in `draw-subgraphs.ts`), on a stretch no edge crosses;
  `frame-titles.ts` widens a frame that has no stretch long enough (title
  plus four). The pathfinder walks across a border but not along it
  (`frame-cost.ts`); crossing the border of a frame that holds both ends of the
  route is dear, and a route that runs on a frame or leaves such a frame is
  routed again with other docks.
- Edge labels and the width of boxes. A label on a vertical line that runs in the
  columns of a box (its docks, `node-docks.ts`) widens that box. The box may
  grow no further than its docks may: `maxSideLength` (MAX_SIDE_GROWTH times
  its natural width, at least 13 for the five docks every side offers), or as
  wide as the lanes of its used docks make it (`maxBoxWidths`). `placeLabel`
  (`grid-label-sizes.ts`) knows these limits per column (`labelWidthLimits`,
  smaller for a line beside the middle of a box, which widens the box on both
  sides). A label that does not fit beside the box moves to another straight
  piece of its line (`withoutOverGrowth`); if none is free of the limit it is
  broken at its blanks (`wrapLabel` in `multiline-draw.ts`, also used for
  self loops) to fit, and a single word longer than the limit widens the box to
  its own length. A pseudo-state (start, end, choice, bar) has no limit.
- Frames hold only their own nodes. Ranks: `grid-frame-order.ts` and
  `grid-frame-positions.ts` keep the members of a frame together on every
  rank and the other nodes beside it. Lanes and subgraphs with their own
  direction know nothing of frames while they place, so `frame-eviction.ts`
  moves a foreign node (or a whole frame that overlaps another) behind the
  frame, across the flow, and closes only the strides that the move emptied.
- Frame ends: an edge may name a subgraph or composite state as its source or
  target (`X --> one`, `A --> B` between composites). When the text is read,
  `parse-frame-ends.ts` settles the IDs: a subgraph with content wins over a
  node of the same ID, and an empty subgraph that an edge names becomes a
  plain node with its title. The converter gives such an edge `fromFrame` /
  `toFrame`, and `from` / `to` hold a proxy, a member of the frame
  (`frame-proxies.ts`): the first source of the frame for an edge that enters
  it, the last sink for one that leaves it. The proxy is never a dock.
  Ranks and placement run over the proxy: `flow-pairs.ts` turns an edge into
  the pairs of nodes it puts in order (source before every source of the
  frame, every sink of the frame before the target), and `grid-layers.ts`
  ends a long edge at the member of the frame on its first or last rank.
  Edges that end at a frame do not raise the levels of lanes. Everything
  about docks, sides, owners and names of an end goes through `edge-ends.ts`;
  the docks of a frame (`frame-docks.ts`) are cells of its frame line in line
  with the middle of a member box, the one in line with the other end first.
  The search may not enter the frame it ends at (`blocked` in
  `pathfinder.getPath`), and the edge stops on the frame line, so the line
  stays whole and the arrowhead stands right before it. Edges that end at a
  frame are not bundled. An edge between a frame and its own content, or a
  frame and itself, is not drawn and reported (`warnFrameEdgeSkipped`).
- Edge from a composite state to a state inside it (state diagrams only, the
  flowchart keeps the warning): `parse-state-hooks.ts` gives the edge a hook
  as its source, a node of the frame that draws nothing (`frame-hook`,
  `frame-hooks.ts`) and is laid out first in its frame and routed like any
  node, along the flow. `reachFrameLines` then prolongs the route from the
  hook to the frame line, where it starts with `┬` (`├` in LR); a bundled
  edge is prolonged in `pathToJunction`, which is what `draw-bundles.ts`
  draws. A frame with a direction of its own is read by its own flow
  (`getEffectiveDirection`): `┬` on top in a TD frame, `├` on the left in an LR
  one, and `grid-parent-placement.ts` puts the hook of a frame that flows
  another way than the diagram beside its first node, across the flow, so the
  line does not run through the starts that stand in a row along it. The frame docks of other edges keep off the line of a hook
  (`frame-docks.ts`). Only a direct member counts: an edge to a state of a
  nested frame, from a state to its frame and a frame to itself are still
  reported and not drawn.
- Bare states of a state diagram (`state c`, `c`): like in Mermaid such a
  state belongs where a transition names it first, not to the composite state
  it is written in (`parse-state-bare.ts`). It is placed at its declaration,
  so it keeps its place in the order, and the first transition in another frame
  takes it over. A declaration with content (`state "Text" as c`, `c : Text`,
  `<<choice>>`) binds it at once; one that no transition names stays where it
  was written. The pending choice, fork and join declarations (`ctx.pending`
  in `parse-state.ts`) are the same idea for states that take their place at
  first use.
- Swimlanes: a flowchart with two or more top-level subgraphs is drawn in
  lanes (`flowchart/grid-lanes.ts`). Each top-level subgraph is a band across
  the flow, in declaration order; nodes outside any subgraph get an unframed
  band in front. The level along the flow is shared by all lanes, back edges
  do not raise it, and the frames of the lanes reach from the first to the
  last level of all lanes.
- Edge merging: an arrow is fed by one owner. The owner of an edge is its
  source, or for the edges of a fan-in bundle the bundle (its target); edges
  of one owner may share cells (fan-out). `flowchart/edge-occupancy.ts`
  remembers the grid cells of every routed edge with its owner (bundles
  first); `pathfinder.ts` prices foreign cells high instead of blocking them,
  so the search always ends. A right-angle crossing stays free, but never on
  a dock: an arrow or a start never sits on a foreign line. Two bundles never
  share the dock of a node (`analyzeEdgeBundles`), and self edges are routed
  first so their fixed sides stay theirs. If an edge still touches a foreign
  one, `redockAwayFromForeignEdges` (`edge-routing.ts`) runs one A* search
  from all allowed docks of the source to all allowed docks of the target.
- Tracks between levels: `flowchart/grid-tracks.ts` gives every gap between
  two levels one row (TD) or column (LR) per owner that has to cross it
  sideways, by shifting the levels behind it before the edges are routed. In
  TD the bundles take fixed tracks: fan-in bundles the upper ones, fan-out
  bundles the lower ones (`junctionRows`).
- Fork and join bars: `state f <<fork>>` and `<<join>>` (`isBarState` in
  `compact-state.ts`) are nameless bars, not boxes. The node is a 5x1 cell
  (1x5 in LR) that draws nothing itself; `flowchart/fork-bars.ts` draws the
  bar after the lines (`drawForkBars`): it erases the junction of the bundles
  at the bar, spans the bar from the outermost line plus two characters and
  gives every line its own column, with the arrowhead directly above the bar
  and the outgoing line directly under it. Lines enter and leave on the
  flow sides only (`barSides`, `alongBars` in `edge-routing.ts`), all lines of
  one side share one dock (`atBar` in `dock-assignment.ts`), and the bundling
  of `edge-bundling.ts` also works in LR, with labels and for long edges at a
  bar. The label of a bundled branch stands on the stem
  (`stemOfBar`). A fork or join in a subgraph with its own direction stays a
  named box, as does one with a self edge (`boxPseudoStatesWithLoops` in
  `converter.ts`; a choice with a self edge is a box with the ◇, as the small
  box has one dock per side and a loop needs two). A second edge between a bar
  and the same state is merged into the first, their labels joined with ` / `
  (`mergeTwinsAtBars`). BT and RL flip the finished picture; the bar is symmetric.
  An edge against the flow (`isAgainstFlow` in `edge-ends.ts`) takes the bar
  on its ends instead: it docks on the side of the node (right, below in LR,
  else left or above), the search prices the room in front of the bars it does
  not belong to (`bar-spans.ts`, so it goes round the branches), and
  `bar-ends.ts` lays its route on the line of the bar. `fork-bars.ts` then
  puts the arrow right behind the bar end. Lines against the flow at one end
  share its dock, so two of them overlap there.

### Adding a kind of diagram

1. Create `engine/diagrams/<kind>/` with a parser, a layout and a drawing step.
2. Export a `<kind>Type` that satisfies `DiagramType` (see `core/types.ts`)
   from the `render.ts` of the folder.
3. Add it to `DIAGRAMS` in `engine/registry.ts`.
