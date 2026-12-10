English | [Deutsch](README.de.md)

# Mermaid for Claude Code

A Claude Code mod that shows Mermaid diagrams as text pictures directly in the chat, without a browser and without dependencies. The plugin is called `chatmaid`.

```text
   ┌─────────┐              ┌─────┐       ┌──────────┐
   │ Browser │              │ API │       │ Database │
   └────┬────┘              └──┬──┘       └─────┬────┘
        │                      │                │
        │     POST /login      │                │
        ├─────────────────────▶│                │
        │                      │                │
        │                      │   find user    │
        │                      ├───────────────▶│
        │                      │                │
        │                      │  user record   │
        │                      │◀╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌┤
        │                      │                │
  ┌alt [password matches]────────────┐          │
  │     │                      │     │          │
  │     │  200 session token   │     │          │
  │     │◀╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌┤     │          │
  │     │                      │     │          │
  ├[wrong password]╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌┤          │
  │     │                      │     │          │
  │     │  401 Unauthorized    │     │          │
  │     │◀╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌┤     │          │
  │     │                      │     │          │
  └──────────────────────────────────┘          │
        │                      │                │
  ┌loop [every 30 s]─────────────────┐          │
  │     │                      │     │          │
  │     │      GET /ping       │     │          │
  │     ├─────────────────────▶│     │          │
  │     │                      │     │          │
  │     │         204          │     │          │
  │     │◀╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌┤     │          │
  │     │                      │     │          │
  └──────────────────────────────────┘          │
        │                      │                │
   ┌────┴────┐              ┌──┴──┐       ┌─────┴────┐
   │ Browser │              │ API │       │ Database │
   └─────────┘              └─────┘       └──────────┘
```

<details><summary>Mermaid source</summary>

```mermaid
sequenceDiagram
  participant B as Browser
  participant A as API
  participant D as Database
  B->>A: POST /login
  A->>D: find user
  D-->>A: user record
  alt password matches
    A-->>B: 200 session token
  else wrong password
    A-->>B: 401 Unauthorized
  end
  loop every 30 s
    B->>A: GET /ping
    A-->>B: 204
  end
```

</details>


## Examples

### State diagram with a composite state

<details><summary>Mermaid source</summary>

```mermaid
stateDiagram-v2
  direction LR
  [*] --> Idle
  Idle --> Active: open
  state Active {
    [*] --> Sync
    Sync --> Ready: done
  }
  Active --> Failed: fail
  Failed --> Idle: retry
```

</details>

```text
                             ┌─ Active ──────────────────────────────┐
                             │                                       │
          ╭───────╮          │           ╭──────╮          ╭───────╮ │          ╭────────╮
╭───╮     │       │          │ ╭───╮     │      │          │       │ │          │        │
│ ● │────►│  Idle ├─ open ──►│ │ ● │────►│ Sync ├─ done ──►│ Ready │ ├─ fail ──►│ Failed │
╰───╯     │       │          │ ╰───╯     │      │          │       │ │          │        │
          ╰───────╯          │           ╰──────╯          ╰───────╯ │          ╰────┬───╯
              ▲              │                                       │               │
              │              │                                       │     ┌─────────┘
            retry            └───────────────────────────────────────┘     │
              │                                                            │
              │                                                            │
              └────────────────────────────────────────────────────────────┘
```

### Class diagram

<details><summary>Mermaid source</summary>

```mermaid
classDiagram
  class Shape {
    +String name
    +area() float
  }
  class Circle {
    +float radius
    +area() float
  }
  class Rectangle {
    +float width
    +float height
    +area() float
  }
  Shape <|-- Circle
  Shape <|-- Rectangle
  class Canvas {
    +draw(Shape s)
  }
  Canvas o-- Shape
```

</details>

```text
           ┌────────────────┐
           │ Canvas         │
           ├────────────────┤
           │                │
           ├────────────────┤
           │ +draw(Shape s) │
           └────────────────┘
                    ◇
                    │
                    │
            ┌───────────────┐
            │ Shape         │
            ├───────────────┤
            │ +name: String │
            ├───────────────┤
            │ +area() float │
            └───────────────┘
                    △
         ┌──────────┴──────────┐
         │                     │
┌────────────────┐    ┌────────────────┐
│ Circle         │    │ Rectangle      │
├────────────────┤    ├────────────────┤
│ +radius: float │    │ +width: float  │
├────────────────┤    │ +height: float │
│ +area() float  │    ├────────────────┤
└────────────────┘    │ +area() float  │
                      └────────────────┘
```

### Gantt chart

<details><summary>Mermaid source</summary>

```mermaid
gantt
  title Release plan
  dateFormat YYYY-MM-DD
  section Design
  Concept     :done, d1, 2026-01-05, 7d
  Prototype   :active, d2, after d1, 10d
  section Build
  Backend     :b1, after d2, 14d
  Frontend    :b2, after d2, 18d
  section Launch
  Testing     :t1, after b2, 7d
  Release     :milestone, after t1, 0d
```

</details>

```text
             Release plan

             2026-01-05    2026-01-19    2026-02-02    2026-02-16
             ┬─────────────┬─────────────┬─────────────┬
Design
  Concept    ▒▒▒▒▒▒▒       ┊             ┊             ┊
  Prototype  ┊      ▓▓▓▓▓▓▓▓▓▓           ┊             ┊
Build
  Backend    ┊             ┊  ██████████████           ┊
  Frontend   ┊             ┊  ██████████████████       ┊
Launch
  Testing    ┊             ┊             ┊      ███████┊
  Release    ┊             ┊             ┊             ◆
```

### Timeline

<details><summary>Mermaid source</summary>

```mermaid
timeline
  title Product history
  2022 : Idea : Prototype
  2023 : First release : 100 users
  2024 : Plugin API : Team plan
  2025 : v2.0 : Open source
```

</details>

```text
                          Product history

  2022           2023               2024            2025
 ──●──────────────●──────────────────●───────────────●─────────────▶
   │              │                  │               │
   ├ Idea         ├ First release    ├ Plugin API    ├ v2.0
   └ Prototype    └ 100 users        └ Team plan     └ Open source
```

### Git graph

<details><summary>Mermaid source</summary>

```mermaid
gitGraph
  commit id: "init"
  branch feature
  checkout feature
  commit id: "add API"
  commit id: "add tests"
  checkout main
  commit id: "fix typo"
  merge feature
  commit id: "release"
```

</details>

```text
 main  feature
 ●              init
 ├─────╮
 │     ●        add API
 │     ●        add tests
 ●     │        fix typo
 ◉─────╯        merge feature
 ●              release
```

## Installation

The mod runs only in Claude Code (it is a mod with a hooks module). It does not work in other terminals or in other tools such as Codex.

From Claude Code 2.1.275, one line in a session is enough:

```text
/plugin install chatmaid --marketplace mburbach/mermaid-for-claude-code
```

Or in two steps:

```text
/plugin marketplace add mburbach/mermaid-for-claude-code
/plugin install chatmaid@chatmaid
```

## Usage

- Claude draws diagrams itself with the tool `show_diagram` when you ask for one or when a picture helps.
- `/mermaid <file>` draws a `.mmd` file or the first Mermaid block of a `.md` file, for example `/mermaid docs/ARCHITECTURE.md`.
- `/mermaid --ascii <file>` draws with `+-|>` only.

The colors follow the theme of Claude Code. Below the picture the mod shows syntax hints when the input has problems.

## Settings

- **ASCII only** (in `/config`): draws with `+-|>` instead of box drawing characters, for terminals without Unicode. Applies to `show_diagram` and `/mermaid`.

## Supported diagram types

| Type | Header |
| --- | --- |
| Flowchart | `graph`, `flowchart` |
| State diagram | `stateDiagram`, `stateDiagram-v2` |
| Sequence diagram | `sequenceDiagram` |
| Class diagram | `classDiagram` |
| ER diagram | `erDiagram` |
| Gantt chart | `gantt` |
| Git graph | `gitGraph` |
| Mind map | `mindmap` |
| Pie chart | `pie` |
| Timeline | `timeline` |
| XY chart | `xychart`, `xychart-beta` |

## Limits

- Other Mermaid diagram types are not drawn; the mod answers with the list of supported headers.
- Rows never wrap. A picture wider than the chat window is cut by the window, not re-flowed.
- Input is limited to 50 000 characters and 2 000 characters per line.
- A picture has at most 1000 columns and 3000 rows. Flowcharts and state diagrams stop at 5000 edges, subgraphs and composite states nest at most 30 levels.
- Drawing has a time budget of 5 seconds. If it runs out, you get an error message instead of a picture.
- Diagram text is treated as untrusted data: control characters are replaced and the text is marked as data for Claude.

## Origin

The renderer Reef in `engine/` is based on [lukilabs/beautiful-mermaid](https://github.com/lukilabs/beautiful-mermaid) (MIT, commit 2ac8bbb) and has been developed independently since November 2026. Parts of the flowchart drawing come from [AlexanderGrooff/mermaid-ascii](https://github.com/AlexanderGrooff/mermaid-ascii). Details and license: [engine/ORIGIN.md](engine/ORIGIN.md) and [engine/LICENSE](engine/LICENSE).

## Contributing

Issues and suggestions are welcome on [GitHub](https://github.com/mburbach/mermaid-for-claude-code/issues).

## License

MIT, see [LICENSE](LICENSE).
