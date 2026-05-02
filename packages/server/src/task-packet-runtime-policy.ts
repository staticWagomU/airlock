import type { ExecutionProfile, TaskPacket } from "@airlock/shared";

export type RuntimeAgentRunner = "mock" | "claude-code" | "codex" | "codex-cli";

// Permission hierarchy rankings (lower index = more restrictive)
const NETWORK_ORDER = ["none", "limited", "normal"] as const;
const FILESYSTEM_ORDER = ["read_only", "workspace_write"] as const;
const GIT_ORDER = ["read_only", "branch_write"] as const;

export function validateTaskPacketAgainstRuntime(args: {
  packet: TaskPacket;
  agentRunnerType?: RuntimeAgentRunner;
}): string[] {
  const runner = args.agentRunnerType ?? "mock";
  if (runner === "mock") return [];

  const requiredTool =
    runner === "codex" || runner === "codex-cli" ? "codex" : "claude_code";
  if (!args.packet.tools.allow.includes(requiredTool)) {
    return [
      `Configured agent runner "${runner}" requires "${requiredTool}" in tools.allow`,
    ];
  }

  return [];
}

export function selectTaskAgentFromPacket(packet: TaskPacket): string {
  if (
    packet.tools.allow.includes("codex") &&
    !packet.tools.allow.includes("claude_code")
  ) {
    return "codex";
  }
  if (
    packet.tools.allow.includes("claude_code") &&
    !packet.tools.allow.includes("codex")
  ) {
    return "claude-code";
  }
  return "";
}

/**
 * Check if a permission level exceeds a maximum allowed level.
 * Returns true if `actual` exceeds `max` in the given order.
 */
function exceedsRank<T extends string>(
  actual: T | undefined,
  max: T,
  order: readonly T[],
): boolean {
  if (actual === undefined) return false;
  const actualIdx = order.indexOf(actual);
  const maxIdx = order.indexOf(max);
  if (actualIdx === -1 || maxIdx === -1) return false;
  return actualIdx > maxIdx;
}

/**
 * Validate a task packet against an execution profile.
 * Checks that the packet's requirements don't exceed the profile's limits.
 * Returns an array of issue descriptions (empty = valid).
 */
export function validateTaskPacketAgainstProfile(
  packet: TaskPacket,
  profile: ExecutionProfile,
): string[] {
  const issues: string[] = [];

  // Check runner adapter is in packet's allowed tools
  const runnerTool =
    profile.runnerAdapter === "claude-code"
      ? "claude_code"
      : profile.runnerAdapter === "codex-cli"
        ? "codex"
        : profile.runnerAdapter;
  if (
    packet.tools.allow.length > 0 &&
    !packet.tools.allow.includes(
      runnerTool as TaskPacket["tools"]["allow"][number],
    )
  ) {
    issues.push(
      `Profile runner "${profile.runnerAdapter}" not in packet tools.allow`,
    );
  }

  // Check permission limits
  if (
    exceedsRank(
      packet.permissions.network,
      profile.maxNetworkPermission,
      NETWORK_ORDER,
    )
  ) {
    issues.push(
      `Packet network "${packet.permissions.network}" exceeds profile max "${profile.maxNetworkPermission}"`,
    );
  }

  if (
    exceedsRank(
      packet.permissions.filesystem,
      profile.maxFilesystemPermission,
      FILESYSTEM_ORDER,
    )
  ) {
    issues.push(
      `Packet filesystem "${packet.permissions.filesystem}" exceeds profile max "${profile.maxFilesystemPermission}"`,
    );
  }

  if (
    exceedsRank(packet.permissions.git, profile.maxGitPermission, GIT_ORDER)
  ) {
    issues.push(
      `Packet git "${packet.permissions.git}" exceeds profile max "${profile.maxGitPermission}"`,
    );
  }

  return issues;
}
