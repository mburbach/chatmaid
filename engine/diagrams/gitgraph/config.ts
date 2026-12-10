// ============================================================================
// GitGraph config
//
// The `gitGraph` settings of Mermaid's configuration that the drawing uses.
// ============================================================================

import { section, setting, type Warn } from '../../core/config-values.js'
import type { DiagramConfig } from '../../core/directives.js'

export interface GitGraphConfig {
  /** Name of the branch that exists before the first command. */
  mainBranchName: string
  /** Lane position of the main branch, like `order:` of other branches. */
  mainBranchOrder: number
  /** false leaves out the header row with the branch names. */
  showBranches: boolean
  /** false leaves out the commit labels; tags stay. */
  showCommitLabel: boolean
}

export const DEFAULT_CONFIG: GitGraphConfig = {
  mainBranchName: 'main',
  mainBranchOrder: 0,
  showBranches: true,
  showCommitLabel: true,
}

export function readGitGraphConfig(config: DiagramConfig | undefined, warn?: Warn): GitGraphConfig {
  const values = section(config, 'gitGraph', warn)
  const d = DEFAULT_CONFIG
  return {
    mainBranchName: setting(values, 'mainBranchName', 'string', d.mainBranchName, warn),
    mainBranchOrder: setting(values, 'mainBranchOrder', 'number', d.mainBranchOrder, warn),
    showBranches: setting(values, 'showBranches', 'boolean', d.showBranches, warn),
    showCommitLabel: setting(values, 'showCommitLabel', 'boolean', d.showCommitLabel, warn),
  }
}
