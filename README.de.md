[English](README.md) | Deutsch

# Mermaid for Claude Code

Ein Claude-Code-Mod, der Mermaid-Diagramme als Textgrafik direkt im Chat anzeigt, ohne Browser und ohne Abhängigkeiten. Das Plugin heißt `chatmaid`.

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

<details><summary>Mermaid-Quelltext</summary>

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


## Beispiele

### Zustandsdiagramm mit zusammengesetztem Zustand

<details><summary>Mermaid-Quelltext</summary>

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

### Klassendiagramm

<details><summary>Mermaid-Quelltext</summary>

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

### Gantt-Diagramm

<details><summary>Mermaid-Quelltext</summary>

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

### Zeitleiste

<details><summary>Mermaid-Quelltext</summary>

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

### Git-Graph

<details><summary>Mermaid-Quelltext</summary>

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

Der Mod läuft nur in Claude Code (er ist ein Mod mit einem hooks-Modul). In anderen Terminals oder Werkzeugen wie Codex funktioniert er nicht.

Ab Claude Code 2.1.275 genügt eine Zeile in einer Session:

```text
/plugin install chatmaid --marketplace mburbach/mermaid-for-claude-code
```

Oder in zwei Schritten:

```text
/plugin marketplace add mburbach/mermaid-for-claude-code
/plugin install chatmaid@chatmaid
```

## Benutzung

- Claude zeichnet Diagramme selbst mit dem Werkzeug `show_diagram`, wenn du danach fragst oder eine Grafik hilft.
- `/mermaid <datei>` zeichnet eine `.mmd`-Datei oder den ersten Mermaid-Block einer `.md`-Datei, zum Beispiel `/mermaid docs/ARCHITECTURE.md`.
- `/mermaid --ascii <datei>` zeichnet nur mit `+-|>`.

Die Farben folgen dem Theme von Claude Code. Unter dem Bild zeigt der Mod Syntaxhinweise, wenn die Eingabe Probleme hat.

## Einstellungen

- **ASCII only** (in `/config`): zeichnet mit `+-|>` statt mit Rahmenzeichen, für Terminals ohne Unicode. Gilt für `show_diagram` und `/mermaid`.

## Unterstützte Diagrammarten

| Art | Kopfzeile |
| --- | --- |
| Flowchart | `graph`, `flowchart` |
| Zustandsdiagramm | `stateDiagram`, `stateDiagram-v2` |
| Sequenzdiagramm | `sequenceDiagram` |
| Klassendiagramm | `classDiagram` |
| ER-Diagramm | `erDiagram` |
| Gantt-Diagramm | `gantt` |
| Git-Graph | `gitGraph` |
| Mindmap | `mindmap` |
| Kreisdiagramm | `pie` |
| Zeitleiste | `timeline` |
| XY-Diagramm | `xychart`, `xychart-beta` |

## Grenzen

- Andere Mermaid-Diagrammarten werden nicht gezeichnet; der Mod antwortet mit der Liste der unterstützten Kopfzeilen.
- Zeilen werden nie umgebrochen. Ein Bild, das breiter ist als das Chatfenster, wird vom Fenster abgeschnitten, nicht neu umbrochen.
- Die Eingabe darf höchstens 50 000 Zeichen lang sein, eine Zeile höchstens 2 000 Zeichen.
- Ein Bild hat höchstens 1000 Spalten und 3000 Zeilen. Flowcharts und Zustandsdiagramme brechen bei 5000 Kanten ab, Subgraphen und zusammengesetzte Zustände dürfen höchstens 30 Ebenen tief verschachtelt sein.
- Das Zeichnen hat ein Zeitbudget von 5 Sekunden. Ist es aufgebraucht, gibt es eine Fehlermeldung statt eines Bildes.
- Der Diagrammtext gilt als nicht vertrauenswürdig: Steuerzeichen werden ersetzt, und der Text ist für Claude als Daten gekennzeichnet.

## Herkunft

Der Zeichner Reef in `engine/` basiert auf [lukilabs/beautiful-mermaid](https://github.com/lukilabs/beautiful-mermaid) (MIT, Commit 2ac8bbb) und ist seit November 2026 eigenständig weiterentwickelt. Teile des Flowchart-Zeichners stammen aus [AlexanderGrooff/mermaid-ascii](https://github.com/AlexanderGrooff/mermaid-ascii). Einzelheiten und Lizenz stehen in [engine/ORIGIN.md](engine/ORIGIN.md) und [engine/LICENSE](engine/LICENSE).

## Mitmachen

Issues und Vorschläge gern auf [GitHub](https://github.com/mburbach/mermaid-for-claude-code/issues).

## Lizenz

MIT, siehe [LICENSE](LICENSE).
