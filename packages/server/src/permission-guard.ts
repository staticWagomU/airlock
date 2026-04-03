import type {
  AgentTool,
  TaskPacketPermissions,
  TaskPacketTools,
} from "@symphony/shared";

/**
 * Error thrown when a runtime operation violates TaskPacket permissions.
 */
export class PermissionViolationError extends Error {
  override readonly name = "PermissionViolationError" as const;
  readonly permissionType: string;
  readonly requestedOperation: string;
  readonly currentLevel: string;

  constructor(
    permissionType: string,
    requestedOperation: string,
    currentLevel: string,
  ) {
    super(
      `Permission violation: ${permissionType} operation "${requestedOperation}" denied (current level: ${currentLevel})`,
    );
    this.permissionType = permissionType;
    this.requestedOperation = requestedOperation;
    this.currentLevel = currentLevel;
  }
}

/**
 * Validates operations against TaskPacket permissions at runtime.
 * Provides physical enforcement beyond prompt-based policy.
 */
export class PermissionGuard {
  private readonly permissions: TaskPacketPermissions;
  private readonly tools: TaskPacketTools;

  constructor(permissions: TaskPacketPermissions, tools: TaskPacketTools) {
    this.permissions = permissions;
    this.tools = tools;
  }

  /**
   * Assert that network access is allowed.
   * Throws PermissionViolationError if network=none.
   */
  assertNetworkAllowed(url?: string): void {
    if (this.permissions.network === "none") {
      const operation = url ? `network access to ${url}` : "network access";
      throw new PermissionViolationError(
        "network",
        operation,
        this.permissions.network,
      );
    }
  }

  /**
   * Assert that git write operations are allowed.
   * Throws PermissionViolationError if git=read_only.
   */
  assertGitWriteAllowed(): void {
    if (this.permissions.git === "read_only") {
      throw new PermissionViolationError(
        "git",
        "write",
        this.permissions.git,
      );
    }
  }

  /**
   * Assert that a specific tool is allowed.
   * When the allow list is empty, all tools are permitted (no restrictions).
   * Throws PermissionViolationError if the tool is not in the allow list.
   */
  assertToolAllowed(tool: string): void {
    if (this.tools.allow.length === 0) {
      return; // Empty allow list = no restrictions
    }
    if (!this.tools.allow.includes(tool as never)) {
      throw new PermissionViolationError(
        "tool",
        tool,
        `allow list: [${this.tools.allow.join(", ")}]`,
      );
    }
  }

  /**
   * Filter a list of AgentTools, returning only those in the allow list.
   * When the allow list is empty, all tools are returned (no restrictions).
   */
  filterTools(availableTools: AgentTool[]): AgentTool[] {
    if (this.tools.allow.length === 0) {
      return availableTools;
    }
    const allowSet = new Set<string>(this.tools.allow);
    return availableTools.filter((tool) => allowSet.has(tool.name));
  }
}

/**
 * Standalone convenience function: filter tools based on packet permissions and tools config.
 * Creates a PermissionGuard internally and delegates to filterTools().
 */
export function filterToolsByPacket(
  availableTools: AgentTool[],
  permissions: TaskPacketPermissions,
  tools: TaskPacketTools,
): AgentTool[] {
  const guard = new PermissionGuard(permissions, tools);
  return guard.filterTools(availableTools);
}
