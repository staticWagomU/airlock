import type { ExecutionProfile, TaskMarkdown } from "@symphony/shared";
import { describe, expect, it } from "vitest";
import {
  intersectAllowedTools,
  narrowPermissionsWithProfile,
  resolveExecutionProfile,
} from "../execution-profile-resolver.js";

// --- Helpers ---

function createTask(overrides: Partial<TaskMarkdown> = {}): TaskMarkdown {
  return {
    id: "task-1",
    source_line: "Fix the bug",
    state: "pending_triage",
    mode: "work",
    repo: "/tmp/repo",
    host: "localhost",
    agent: "",
    priority: 0,
    created_at: "2026-01-01T00:00:00.000Z",
    updated_at: "2026-01-01T00:00:00.000Z",
    workspace: "/tmp/workspace",
    branch: "main",
    blocked_by: [],
    retry_count: 0,
    lease_token: null,
    ...overrides,
  };
}

function createProfile(
  overrides: Partial<ExecutionProfile> = {},
): ExecutionProfile {
  return {
    profileId: "profile-default",
    displayName: "Default Profile",
    runnerAdapter: "claude-code",
    sandboxPolicy: "standard",
    approvalPolicy: "unsafe_only",
    allowedTools: [],
    maxNetworkPermission: "normal",
    maxFilesystemPermission: "workspace_write",
    maxGitPermission: "branch_write",
    preferredTarget: "auto",
    ...overrides,
  };
}

// --- resolveExecutionProfile ---

describe("resolveExecutionProfile", () => {
  const profileA = createProfile({ profileId: "profile-a", displayName: "A" });
  const profileB = createProfile({ profileId: "profile-b", displayName: "B" });
  const profiles = [profileA, profileB];

  it("returns profile matching task.execution_profile_ref", () => {
    const task = createTask({ execution_profile_ref: "profile-b" });
    const result = resolveExecutionProfile(task, profiles);
    expect(result).toBe(profileB);
  });

  it("returns default profile when task has no ref", () => {
    const task = createTask(); // no execution_profile_ref
    const result = resolveExecutionProfile(task, profiles, "profile-a");
    expect(result).toBe(profileA);
  });

  it("returns undefined when no match and no default", () => {
    const task = createTask(); // no execution_profile_ref
    const result = resolveExecutionProfile(task, profiles);
    expect(result).toBeUndefined();
  });

  it("task ref takes priority over default", () => {
    const task = createTask({ execution_profile_ref: "profile-b" });
    const result = resolveExecutionProfile(task, profiles, "profile-a");
    expect(result).toBe(profileB);
  });

  it("returns undefined for empty profiles array", () => {
    const task = createTask({ execution_profile_ref: "profile-a" });
    const result = resolveExecutionProfile(task, [], "profile-a");
    expect(result).toBeUndefined();
  });

  it("falls back to default when task ref does not match any profile", () => {
    const task = createTask({ execution_profile_ref: "nonexistent" });
    const result = resolveExecutionProfile(task, profiles, "profile-a");
    expect(result).toBe(profileA);
  });
});

// --- narrowPermissionsWithProfile ---

describe("narrowPermissionsWithProfile", () => {
  it("returns more restrictive when profile is stricter", () => {
    const profile = createProfile({ maxNetworkPermission: "none" });
    const result = narrowPermissionsWithProfile(
      { network: "normal", filesystem: "workspace_write", git: "branch_write" },
      profile,
    );
    expect(result.network).toBe("none");
  });

  it("returns more restrictive when task is stricter", () => {
    const profile = createProfile({ maxNetworkPermission: "normal" });
    const result = narrowPermissionsWithProfile(
      { network: "limited", filesystem: "workspace_write", git: "branch_write" },
      profile,
    );
    expect(result.network).toBe("limited");
  });

  it("handles all 3 dimensions correctly", () => {
    const profile = createProfile({
      maxNetworkPermission: "limited",
      maxFilesystemPermission: "read_only",
      maxGitPermission: "read_only",
    });
    const result = narrowPermissionsWithProfile(
      { network: "normal", filesystem: "workspace_write", git: "branch_write" },
      profile,
    );
    expect(result.network).toBe("limited");
    expect(result.filesystem).toBe("read_only");
    expect(result.git).toBe("read_only");
  });

  it("uses profile value when task has no restriction for that dimension", () => {
    const profile = createProfile({
      maxNetworkPermission: "limited",
      maxFilesystemPermission: "read_only",
      maxGitPermission: "read_only",
    });
    // Empty object means all dimensions are undefined
    const result = narrowPermissionsWithProfile({}, profile);
    expect(result.network).toBe("limited");
    expect(result.filesystem).toBe("read_only");
    expect(result.git).toBe("read_only");
  });

  it("uses task value when task is more restrictive than profile", () => {
    const profile = createProfile({
      maxNetworkPermission: "normal",
      maxFilesystemPermission: "workspace_write",
      maxGitPermission: "branch_write",
    });
    const result = narrowPermissionsWithProfile(
      { network: "none", filesystem: "read_only", git: "read_only" },
      profile,
    );
    expect(result.network).toBe("none");
    expect(result.filesystem).toBe("read_only");
    expect(result.git).toBe("read_only");
  });

  it("returns identical values when task and profile match", () => {
    const profile = createProfile({
      maxNetworkPermission: "limited",
      maxFilesystemPermission: "read_only",
      maxGitPermission: "read_only",
    });
    const result = narrowPermissionsWithProfile(
      { network: "limited", filesystem: "read_only", git: "read_only" },
      profile,
    );
    expect(result.network).toBe("limited");
    expect(result.filesystem).toBe("read_only");
    expect(result.git).toBe("read_only");
  });
});

// --- intersectAllowedTools ---

describe("intersectAllowedTools", () => {
  it("returns intersection of both non-empty lists", () => {
    const result = intersectAllowedTools(
      ["claude_code", "shell"],
      ["shell", "tests"],
    );
    expect(result).toEqual(["shell"]);
  });

  it("returns profile tools when packet allows all (empty)", () => {
    const result = intersectAllowedTools(["claude_code", "shell"], []);
    expect(result).toEqual(["claude_code", "shell"]);
  });

  it("returns packet tools when profile allows all (empty)", () => {
    const result = intersectAllowedTools([], ["codex", "tests"]);
    expect(result).toEqual(["codex", "tests"]);
  });

  it("returns empty intersection when no overlap", () => {
    const result = intersectAllowedTools(["claude_code"], ["codex"]);
    expect(result).toEqual([]);
  });

  it("both empty returns empty (both allow all)", () => {
    const result = intersectAllowedTools([], []);
    expect(result).toEqual([]);
  });

  it("preserves order from packet tools", () => {
    const result = intersectAllowedTools(
      ["tests", "shell", "claude_code"],
      ["claude_code", "tests"],
    );
    expect(result).toEqual(["claude_code", "tests"]);
  });
});
