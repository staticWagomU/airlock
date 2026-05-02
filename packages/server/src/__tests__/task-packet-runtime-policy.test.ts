import type { ExecutionProfile, TaskPacket } from "@airlock/shared";
import { describe, expect, it } from "vitest";
import {
  selectTaskAgentFromPacket,
  validateTaskPacketAgainstProfile,
  validateTaskPacketAgainstRuntime,
} from "../task-packet-runtime-policy.js";

function createPacket(overrides: Partial<TaskPacket> = {}): TaskPacket {
  return {
    packetId: "packet-1",
    boundary: "work",
    requester: "work_crew",
    executionTarget: "remote",
    repo: { path: "/tmp/repo" },
    objective: {
      title: "Investigate",
      description: "Investigate",
      successCriteria: [],
    },
    context: {
      summary: "Investigate",
      relevantFacts: [],
      relatedLinks: [],
    },
    memoryRefs: { shortTerm: [], longTerm: [] },
    permissions: {
      filesystem: "workspace_write",
      network: "limited",
      git: "branch_write",
      externalComms: "forbidden",
    },
    tools: { allow: ["codex"] },
    outputs: {
      requirePatch: true,
      requireSummary: true,
      requireTestResults: false,
    },
    provenance: {
      taskId: "ambient-1",
      createdAt: "2026-01-01T00:00:00.000Z",
    },
    ...overrides,
  };
}

describe("task-packet-runtime-policy", () => {
  it("flags mismatched runtime runner permissions", () => {
    const issues = validateTaskPacketAgainstRuntime({
      packet: createPacket(),
      agentRunnerType: "claude-code",
    });
    expect(issues.length).toBeGreaterThan(0);
  });

  it("selects task agent from allowed tools", () => {
    expect(selectTaskAgentFromPacket(createPacket())).toBe("codex");
    expect(
      selectTaskAgentFromPacket(createPacket({ tools: { allow: ["claude_code"] } })),
    ).toBe("claude-code");
  });
});

// --- Helpers for profile tests ---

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

describe("validateTaskPacketAgainstProfile", () => {
  it("returns no issues when profile and packet are compatible", () => {
    const packet = createPacket({
      tools: { allow: ["claude_code"] },
      permissions: {
        network: "limited",
        filesystem: "workspace_write",
        git: "branch_write",
        externalComms: "forbidden",
      },
    });
    const profile = createProfile({
      runnerAdapter: "claude-code",
      maxNetworkPermission: "normal",
      maxFilesystemPermission: "workspace_write",
      maxGitPermission: "branch_write",
    });
    const issues = validateTaskPacketAgainstProfile(packet, profile);
    expect(issues).toEqual([]);
  });

  it("reports issue when profile runner not in packet tools.allow", () => {
    const packet = createPacket({
      tools: { allow: ["codex"] }, // only codex allowed
    });
    const profile = createProfile({
      runnerAdapter: "claude-code", // wants claude_code
    });
    const issues = validateTaskPacketAgainstProfile(packet, profile);
    expect(issues.length).toBeGreaterThan(0);
    expect(issues[0]).toContain("runner");
  });

  it("reports issue when packet network permission exceeds profile max", () => {
    const packet = createPacket({
      tools: { allow: ["claude_code"] },
      permissions: {
        network: "normal",
        filesystem: "workspace_write",
        git: "branch_write",
        externalComms: "forbidden",
      },
    });
    const profile = createProfile({
      runnerAdapter: "claude-code",
      maxNetworkPermission: "none",
    });
    const issues = validateTaskPacketAgainstProfile(packet, profile);
    expect(issues.some((i) => i.includes("network"))).toBe(true);
  });

  it("reports issue when packet filesystem permission exceeds profile max", () => {
    const packet = createPacket({
      tools: { allow: ["claude_code"] },
      permissions: {
        network: "none",
        filesystem: "workspace_write",
        git: "read_only",
        externalComms: "forbidden",
      },
    });
    const profile = createProfile({
      runnerAdapter: "claude-code",
      maxFilesystemPermission: "read_only",
    });
    const issues = validateTaskPacketAgainstProfile(packet, profile);
    expect(issues.some((i) => i.includes("filesystem"))).toBe(true);
  });

  it("reports issue when packet git permission exceeds profile max", () => {
    const packet = createPacket({
      tools: { allow: ["claude_code"] },
      permissions: {
        network: "none",
        filesystem: "read_only",
        git: "branch_write",
        externalComms: "forbidden",
      },
    });
    const profile = createProfile({
      runnerAdapter: "claude-code",
      maxGitPermission: "read_only",
    });
    const issues = validateTaskPacketAgainstProfile(packet, profile);
    expect(issues.some((i) => i.includes("git"))).toBe(true);
  });

  it("returns no issues when packet tools.allow is empty (allows all)", () => {
    const packet = createPacket({
      tools: { allow: [] }, // empty = allow all
      permissions: {
        network: "limited",
        filesystem: "read_only",
        git: "read_only",
        externalComms: "forbidden",
      },
    });
    const profile = createProfile({
      runnerAdapter: "claude-code",
      maxNetworkPermission: "normal",
      maxFilesystemPermission: "workspace_write",
      maxGitPermission: "branch_write",
    });
    const issues = validateTaskPacketAgainstProfile(packet, profile);
    expect(issues).toEqual([]);
  });

  it("reports multiple issues simultaneously", () => {
    const packet = createPacket({
      tools: { allow: ["codex"] }, // runner mismatch
      permissions: {
        network: "normal",       // exceeds "none"
        filesystem: "workspace_write", // exceeds "read_only"
        git: "branch_write",     // exceeds "read_only"
        externalComms: "forbidden",
      },
    });
    const profile = createProfile({
      runnerAdapter: "claude-code",
      maxNetworkPermission: "none",
      maxFilesystemPermission: "read_only",
      maxGitPermission: "read_only",
    });
    const issues = validateTaskPacketAgainstProfile(packet, profile);
    expect(issues.length).toBe(4);
  });

  it("codex runner maps to 'codex' tool name", () => {
    const packet = createPacket({
      tools: { allow: ["codex"] },
      permissions: {
        network: "none",
        filesystem: "read_only",
        git: "read_only",
        externalComms: "forbidden",
      },
    });
    const profile = createProfile({
      runnerAdapter: "codex",
      maxNetworkPermission: "normal",
      maxFilesystemPermission: "workspace_write",
      maxGitPermission: "branch_write",
    });
    const issues = validateTaskPacketAgainstProfile(packet, profile);
    expect(issues).toEqual([]);
  });

  it("codex-cli runner maps to 'codex' tool name", () => {
    const packet = createPacket({
      tools: { allow: ["codex"] },
      permissions: {
        network: "none",
        filesystem: "read_only",
        git: "read_only",
        externalComms: "forbidden",
      },
    });
    const profile = createProfile({
      runnerAdapter: "codex-cli",
      maxNetworkPermission: "normal",
      maxFilesystemPermission: "workspace_write",
      maxGitPermission: "branch_write",
    });
    const issues = validateTaskPacketAgainstProfile(packet, profile);
    expect(issues).toEqual([]);
  });
});
