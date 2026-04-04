/**
 * execution-profile-resolver.ts
 *
 * Resolve which ExecutionProfile to use for a given task.
 * Provides permission narrowing and tool intersection utilities
 * for profile-aware dispatch.
 */

import type { ExecutionProfile, TaskMarkdown } from "@symphony/shared";

/**
 * Resolve which ExecutionProfile to use for a task.
 * Resolution order:
 * 1. Task's execution_profile_ref (if set in task markdown)
 * 2. Default profile from config
 * 3. Undefined (fall back to global config.agentRunner)
 */
export function resolveExecutionProfile(
  task: TaskMarkdown,
  profiles: ExecutionProfile[],
  defaultProfileId?: string,
): ExecutionProfile | undefined {
  // Check task-level ref first
  if (task.execution_profile_ref) {
    const found = profiles.find(
      (p) => p.profileId === task.execution_profile_ref,
    );
    if (found) return found;
  }
  // Fall back to default
  if (defaultProfileId) {
    return profiles.find((p) => p.profileId === defaultProfileId);
  }
  return undefined;
}

// Permission hierarchy rankings (lower index = more restrictive)
const NETWORK_RANK = ["none", "limited", "normal"] as const;
const FILESYSTEM_RANK = ["read_only", "workspace_write"] as const;
const GIT_RANK = ["read_only", "branch_write"] as const;

/**
 * Pick the more restrictive value from two ranked permission levels.
 * Returns the value with the lower rank (more restrictive).
 */
function narrowRanked<T extends string>(
  a: T | undefined,
  b: T,
  order: readonly T[],
): T {
  if (a === undefined) return b;
  const aIdx = order.indexOf(a);
  const bIdx = order.indexOf(b);
  if (aIdx === -1) return b;
  if (bIdx === -1) return a;
  return aIdx <= bIdx ? a : b;
}

/**
 * Narrow a task's permissions against an execution profile's max permissions.
 * Returns the more restrictive value for each permission dimension.
 */
export function narrowPermissionsWithProfile(
  taskPermissions: {
    network?: "none" | "limited" | "normal";
    filesystem?: "read_only" | "workspace_write";
    git?: "read_only" | "branch_write";
  },
  profile: ExecutionProfile,
): {
  network: "none" | "limited" | "normal";
  filesystem: "read_only" | "workspace_write";
  git: "read_only" | "branch_write";
} {
  return {
    network: narrowRanked(
      taskPermissions.network,
      profile.maxNetworkPermission,
      NETWORK_RANK,
    ),
    filesystem: narrowRanked(
      taskPermissions.filesystem,
      profile.maxFilesystemPermission,
      FILESYSTEM_RANK,
    ),
    git: narrowRanked(taskPermissions.git, profile.maxGitPermission, GIT_RANK),
  };
}

/**
 * Get the effective allowed tools by intersecting profile and task packet tools.
 * An empty array means "allow all" — so if either side allows all, use the other.
 */
export function intersectAllowedTools(
  profileTools: string[],
  packetTools: string[],
): string[] {
  if (profileTools.length === 0) return packetTools; // profile allows all
  if (packetTools.length === 0) return profileTools; // packet allows all
  return packetTools.filter((t) => profileTools.includes(t));
}
