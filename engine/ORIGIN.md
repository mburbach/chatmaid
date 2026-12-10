# Origin of Reef

Reef, the renderer in `engine/`, started as a copy of the ASCII renderer and
the parsers of
beautiful-mermaid:

- Source: https://github.com/lukilabs/beautiful-mermaid
- Commit: 2ac8bbbb060ca0a65a6a21f3200bd99b1587b488
- License: MIT, Copyright (c) 2026 Craft Docs. The license text of the
  original is kept in `LICENSE` in this folder.

Parts of the flowchart code are ported from AlexanderGrooff/mermaid-ascii
(Go). The header of each such file names the Go file it comes from.

Since November 2026 Reef is our own. It has been developed
and restructured independently of the original. Changes are no longer listed
one by one. They are in the git history.
