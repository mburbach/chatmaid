// Input of the mod's own show_diagram tool, for type checking.
// The engine writes into .claude-plugin/types/claude-code-mcp/ only the tools
// that were already connected at load time. The mod's own tool is created at
// session start and is missing there. Without this entry TypeScript rejects
// the name in the filter of on('tool.call').
// Must match INPUT_SCHEMA in show-diagram.ts.

export {}
declare module 'claude-code' {
  interface McpToolInputs {
    /** Shows the user a Mermaid diagram as a text picture directly in the chat. */
    'mcp__chatmaid__show_diagram': {
      /** The Mermaid text, starting with the header line. */
      source: string
      /** Short title shown above the picture. */
      title?: string
    }
  }
}
