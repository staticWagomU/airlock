import { describe, expect, it } from "vitest";
import {
  type ExecutionProfile,
  executionProfileSchema,
  runnerAdapterSchema,
  sandboxPolicySchema,
  executionApprovalPolicySchema,
} from "../execution-profile.js";

describe("ExecutionProfile", () => {
  const validProfile: Omit<
    ExecutionProfile,
    | "sandboxPolicy"
    | "approvalPolicy"
    | "allowedTools"
    | "maxNetworkPermission"
    | "maxFilesystemPermission"
    | "maxGitPermission"
    | "preferredTarget"
  > = {
    profileId: "default-exec",
    displayName: "Default Execution",
    runnerAdapter: "claude-code",
  };

  it("should parse a valid ExecutionProfile successfully", () => {
    const result = executionProfileSchema.parse(validProfile);
    expect(result.profileId).toBe("default-exec");
    expect(result.displayName).toBe("Default Execution");
    expect(result.runnerAdapter).toBe("claude-code");
  });

  it("should accept all runner adapter values", () => {
    for (const adapter of ["mock", "claude-code", "codex", "codex-cli"] as const) {
      const result = executionProfileSchema.parse({
        ...validProfile,
        runnerAdapter: adapter,
      });
      expect(result.runnerAdapter).toBe(adapter);
    }
  });

  it("should reject invalid runnerAdapter", () => {
    expect(() =>
      executionProfileSchema.parse({
        ...validProfile,
        runnerAdapter: "gpt-pilot",
      }),
    ).toThrow();
  });

  it("should apply default sandboxPolicy='standard'", () => {
    const result = executionProfileSchema.parse(validProfile);
    expect(result.sandboxPolicy).toBe("standard");
  });

  it("should apply default approvalPolicy='unsafe_only'", () => {
    const result = executionProfileSchema.parse(validProfile);
    expect(result.approvalPolicy).toBe("unsafe_only");
  });

  it("should apply default allowedTools=[]", () => {
    const result = executionProfileSchema.parse(validProfile);
    expect(result.allowedTools).toEqual([]);
  });

  it("should apply default maxNetworkPermission='normal'", () => {
    const result = executionProfileSchema.parse(validProfile);
    expect(result.maxNetworkPermission).toBe("normal");
  });

  it("should apply default maxFilesystemPermission='workspace_write'", () => {
    const result = executionProfileSchema.parse(validProfile);
    expect(result.maxFilesystemPermission).toBe("workspace_write");
  });

  it("should apply default maxGitPermission='branch_write'", () => {
    const result = executionProfileSchema.parse(validProfile);
    expect(result.maxGitPermission).toBe("branch_write");
  });

  it("should apply default preferredTarget='auto'", () => {
    const result = executionProfileSchema.parse(validProfile);
    expect(result.preferredTarget).toBe("auto");
  });

  it("should accept valid ModelRef for defaultModelRef", () => {
    const result = executionProfileSchema.parse({
      ...validProfile,
      defaultModelRef: "openai/gpt-4o",
    });
    expect(result.defaultModelRef).toBe("openai/gpt-4o");
  });

  it("should accept optional defaultModelRef when omitted", () => {
    const result = executionProfileSchema.parse(validProfile);
    expect(result.defaultModelRef).toBeUndefined();
  });

  it("should accept all sandboxPolicy values", () => {
    for (const policy of ["strict", "standard", "permissive"] as const) {
      const result = sandboxPolicySchema.parse(policy);
      expect(result).toBe(policy);
    }
  });

  it("should accept all approval policy values", () => {
    for (const policy of ["always", "unsafe_only", "never"] as const) {
      const result = executionApprovalPolicySchema.parse(policy);
      expect(result).toBe(policy);
    }
  });

  it("should accept all permission enum values", () => {
    const result = executionProfileSchema.parse({
      ...validProfile,
      maxNetworkPermission: "none",
      maxFilesystemPermission: "read_only",
      maxGitPermission: "read_only",
      preferredTarget: "local",
    });
    expect(result.maxNetworkPermission).toBe("none");
    expect(result.maxFilesystemPermission).toBe("read_only");
    expect(result.maxGitPermission).toBe("read_only");
    expect(result.preferredTarget).toBe("local");
  });

  it("should reject missing required profileId", () => {
    const { profileId: _, ...without } = validProfile;
    expect(() => executionProfileSchema.parse(without)).toThrow();
  });

  it("should reject missing required displayName", () => {
    const { displayName: _, ...without } = validProfile;
    expect(() => executionProfileSchema.parse(without)).toThrow();
  });

  it("should reject missing required runnerAdapter", () => {
    const { runnerAdapter: _, ...without } = validProfile;
    expect(() => executionProfileSchema.parse(without)).toThrow();
  });
});
