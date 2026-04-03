import type { AgentTool } from "@symphony/shared";
import type {
  ExecutorTool,
  GitPermission,
  NetworkPermission,
  TaskPacketPermissions,
  TaskPacketTools,
} from "@symphony/shared";
import { describe, expect, it } from "vitest";
import {
  PermissionGuard,
  PermissionViolationError,
  filterToolsByPacket,
} from "../permission-guard.js";

// ---------- helpers ----------

function makePermissions(
  overrides: Partial<TaskPacketPermissions> = {},
): TaskPacketPermissions {
  return {
    filesystem: "workspace_write",
    network: "normal",
    git: "branch_write",
    externalComms: "forbidden",
    ...overrides,
  };
}

function makeTools(allow: ExecutorTool[] = []): TaskPacketTools {
  return { allow };
}

function makeTool(name: string, safe = true): AgentTool {
  return { name, description: `Tool ${name}`, parameters: {}, safe };
}

// ---------- PermissionViolationError ----------

describe("PermissionViolationError", () => {
  it("should be an instance of Error", () => {
    const err = new PermissionViolationError("network", "fetch", "none");
    expect(err).toBeInstanceOf(Error);
  });

  it("should have name PermissionViolationError", () => {
    const err = new PermissionViolationError("network", "fetch", "none");
    expect(err.name).toBe("PermissionViolationError");
  });

  it("should expose permissionType, requestedOperation, currentLevel", () => {
    const err = new PermissionViolationError("git", "push", "read_only");
    expect(err.permissionType).toBe("git");
    expect(err.requestedOperation).toBe("push");
    expect(err.currentLevel).toBe("read_only");
  });

  it("should include details in the message", () => {
    const err = new PermissionViolationError("tool", "shell", "not in allow list");
    expect(err.message).toContain("tool");
    expect(err.message).toContain("shell");
  });
});

// ---------- PermissionGuard - network ----------

describe("PermissionGuard.assertNetworkAllowed", () => {
  it("should throw when network=none", () => {
    const guard = new PermissionGuard(makePermissions({ network: "none" }), makeTools());
    expect(() => guard.assertNetworkAllowed()).toThrow(PermissionViolationError);
  });

  it("should throw when network=none with a URL argument", () => {
    const guard = new PermissionGuard(makePermissions({ network: "none" }), makeTools());
    expect(() => guard.assertNetworkAllowed("https://example.com")).toThrow(
      PermissionViolationError,
    );
  });

  it("should include URL in the error when provided", () => {
    const guard = new PermissionGuard(makePermissions({ network: "none" }), makeTools());
    try {
      guard.assertNetworkAllowed("https://example.com");
      expect.fail("should have thrown");
    } catch (e) {
      expect(e).toBeInstanceOf(PermissionViolationError);
      expect((e as PermissionViolationError).requestedOperation).toContain(
        "https://example.com",
      );
    }
  });

  it("should NOT throw when network=limited", () => {
    const guard = new PermissionGuard(makePermissions({ network: "limited" }), makeTools());
    expect(() => guard.assertNetworkAllowed()).not.toThrow();
  });

  it("should NOT throw when network=normal", () => {
    const guard = new PermissionGuard(makePermissions({ network: "normal" }), makeTools());
    expect(() => guard.assertNetworkAllowed()).not.toThrow();
  });
});

// ---------- PermissionGuard - git ----------

describe("PermissionGuard.assertGitWriteAllowed", () => {
  it("should throw when git=read_only", () => {
    const guard = new PermissionGuard(makePermissions({ git: "read_only" }), makeTools());
    expect(() => guard.assertGitWriteAllowed()).toThrow(PermissionViolationError);
  });

  it("should NOT throw when git=branch_write", () => {
    const guard = new PermissionGuard(makePermissions({ git: "branch_write" }), makeTools());
    expect(() => guard.assertGitWriteAllowed()).not.toThrow();
  });

  it("error should have correct permissionType", () => {
    const guard = new PermissionGuard(makePermissions({ git: "read_only" }), makeTools());
    try {
      guard.assertGitWriteAllowed();
      expect.fail("should have thrown");
    } catch (e) {
      expect(e).toBeInstanceOf(PermissionViolationError);
      expect((e as PermissionViolationError).permissionType).toBe("git");
      expect((e as PermissionViolationError).currentLevel).toBe("read_only");
    }
  });
});

// ---------- PermissionGuard - tool allow list ----------

describe("PermissionGuard.assertToolAllowed", () => {
  it("should NOT throw when tool is in allow list", () => {
    const guard = new PermissionGuard(
      makePermissions(),
      makeTools(["claude_code", "tests"]),
    );
    expect(() => guard.assertToolAllowed("claude_code")).not.toThrow();
    expect(() => guard.assertToolAllowed("tests")).not.toThrow();
  });

  it("should throw when tool is NOT in allow list", () => {
    const guard = new PermissionGuard(
      makePermissions(),
      makeTools(["claude_code"]),
    );
    expect(() => guard.assertToolAllowed("shell")).toThrow(
      PermissionViolationError,
    );
  });

  it("should throw with correct fields", () => {
    const guard = new PermissionGuard(
      makePermissions(),
      makeTools(["tests"]),
    );
    try {
      guard.assertToolAllowed("codex");
      expect.fail("should have thrown");
    } catch (e) {
      expect(e).toBeInstanceOf(PermissionViolationError);
      const err = e as PermissionViolationError;
      expect(err.permissionType).toBe("tool");
      expect(err.requestedOperation).toBe("codex");
      expect(err.currentLevel).toContain("tests");
    }
  });

  it("should allow any tool when allow list is empty", () => {
    const guard = new PermissionGuard(makePermissions(), makeTools([]));
    // Empty allow list means no tool restrictions
    expect(() => guard.assertToolAllowed("shell")).not.toThrow();
    expect(() => guard.assertToolAllowed("codex")).not.toThrow();
  });
});

// ---------- PermissionGuard - filterTools ----------

describe("PermissionGuard.filterTools", () => {
  it("should return only tools in the allow list", () => {
    const guard = new PermissionGuard(
      makePermissions(),
      makeTools(["claude_code", "tests"]),
    );
    const available = [
      makeTool("claude_code"),
      makeTool("codex"),
      makeTool("shell"),
      makeTool("tests"),
    ];
    const filtered = guard.filterTools(available);
    expect(filtered.map((t) => t.name)).toEqual(["claude_code", "tests"]);
  });

  it("should return all tools when allow list is empty", () => {
    const guard = new PermissionGuard(makePermissions(), makeTools([]));
    const available = [makeTool("claude_code"), makeTool("shell")];
    const filtered = guard.filterTools(available);
    expect(filtered).toHaveLength(2);
  });

  it("should return empty array when no tools match", () => {
    const guard = new PermissionGuard(
      makePermissions(),
      makeTools(["tests"]),
    );
    const available = [makeTool("claude_code"), makeTool("shell")];
    const filtered = guard.filterTools(available);
    expect(filtered).toHaveLength(0);
  });

  it("should not mutate the input array", () => {
    const guard = new PermissionGuard(
      makePermissions(),
      makeTools(["claude_code"]),
    );
    const available = [makeTool("claude_code"), makeTool("shell")];
    const copy = [...available];
    guard.filterTools(available);
    expect(available).toEqual(copy);
  });
});

// ---------- filterToolsByPacket (standalone function) ----------

describe("filterToolsByPacket", () => {
  it("should filter tools based on packet permissions and tools", () => {
    const permissions = makePermissions();
    const tools = makeTools(["claude_code", "shell"]);
    const available = [
      makeTool("claude_code"),
      makeTool("codex"),
      makeTool("shell"),
      makeTool("tests"),
    ];
    const filtered = filterToolsByPacket(available, permissions, tools);
    expect(filtered.map((t) => t.name)).toEqual(["claude_code", "shell"]);
  });

  it("should return all tools when allow list is empty", () => {
    const permissions = makePermissions();
    const tools = makeTools([]);
    const available = [makeTool("claude_code"), makeTool("shell")];
    const filtered = filterToolsByPacket(available, permissions, tools);
    expect(filtered).toHaveLength(2);
  });
});
