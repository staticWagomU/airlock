import type { ExecutionArtifacts, VerificationResult } from "@symphony/shared";
import { describe, expect, it, vi } from "vitest";
import {
  collectArtifactsFromWorkspace,
  parseVerificationResultsFromOutput,
  parseFollowUpsFromOutput,
} from "../execution-artifacts.js";

// --- parseVerificationResultsFromOutput ---

describe("parseVerificationResultsFromOutput", () => {
  it("parses vitest summary with passed tests", () => {
    const output = [
      "stdout | unknown test",
      " ✓ src/__tests__/foo.test.ts (3 tests) 120ms",
      " ✓ src/__tests__/bar.test.ts (5 tests) 80ms",
      "",
      " Test Files  2 passed (2)",
      " Tests  8 passed (8)",
      " Duration  1.23s",
    ].join("\n");

    const results = parseVerificationResultsFromOutput(output);
    expect(results).toEqual([
      expect.objectContaining({
        name: "tests",
        status: "passed",
      }),
    ]);
    expect(results[0].details).toContain("8 passed");
  });

  it("parses vitest summary with failures", () => {
    const output = [
      " ✓ src/__tests__/ok.test.ts (2 tests)",
      " × src/__tests__/bad.test.ts (1 test)",
      "",
      " Test Files  1 failed | 1 passed (2)",
      " Tests  1 failed | 2 passed (3)",
      " Duration  2.00s",
    ].join("\n");

    const results = parseVerificationResultsFromOutput(output);
    expect(results).toEqual([
      expect.objectContaining({
        name: "tests",
        status: "failed",
      }),
    ]);
    expect(results[0].details).toContain("1 failed");
  });

  it("returns empty array when no test output detected", () => {
    const output = "Just some random agent output\nNo test results here";
    const results = parseVerificationResultsFromOutput(output);
    expect(results).toEqual([]);
  });

  it("parses jest-style summary", () => {
    const output = [
      "Test Suites: 1 failed, 2 passed, 3 total",
      "Tests:       1 failed, 5 passed, 6 total",
      "Time:        3.14s",
    ].join("\n");

    const results = parseVerificationResultsFromOutput(output);
    expect(results).toEqual([
      expect.objectContaining({
        name: "tests",
        status: "failed",
      }),
    ]);
    expect(results[0].details).toContain("1 failed");
  });
});

// --- parseFollowUpsFromOutput ---

describe("parseFollowUpsFromOutput", () => {
  it("extracts follow-up items from structured output", () => {
    const output = [
      "Task completed successfully.",
      "",
      "Follow-ups:",
      "- Add integration tests for edge cases",
      "- Update documentation for new API",
      "- Consider refactoring the parser module",
    ].join("\n");

    const followUps = parseFollowUpsFromOutput(output);
    expect(followUps).toEqual([
      "Add integration tests for edge cases",
      "Update documentation for new API",
      "Consider refactoring the parser module",
    ]);
  });

  it("extracts TODO items as follow-ups", () => {
    const output = [
      "Implementation done.",
      "",
      "TODO:",
      "- Write more tests",
      "- Fix linting issues",
    ].join("\n");

    const followUps = parseFollowUpsFromOutput(output);
    expect(followUps).toEqual([
      "Write more tests",
      "Fix linting issues",
    ]);
  });

  it("returns empty array when no follow-ups detected", () => {
    const output = "All done. No further action needed.";
    const followUps = parseFollowUpsFromOutput(output);
    expect(followUps).toEqual([]);
  });
});

// --- collectArtifactsFromWorkspace ---

describe("collectArtifactsFromWorkspace", () => {
  it("collects patchRef from git when changes exist", async () => {
    const execGit = vi.fn().mockResolvedValue("abc123def456\n");
    const artifacts = await collectArtifactsFromWorkspace({
      workspacePath: "/tmp/workspace",
      agentOutput: "",
      execCommand: execGit,
    });

    expect(execGit).toHaveBeenCalledWith(
      "git",
      ["rev-parse", "HEAD"],
      "/tmp/workspace",
    );
    expect(artifacts.patchRef).toBe("abc123def456");
  });

  it("sets patchRef to undefined when git command fails", async () => {
    const execGit = vi.fn().mockRejectedValue(new Error("not a git repo"));
    const artifacts = await collectArtifactsFromWorkspace({
      workspacePath: "/tmp/workspace",
      agentOutput: "",
      execCommand: execGit,
    });

    expect(artifacts.patchRef).toBeUndefined();
  });

  it("combines verification results and follow-ups from agent output", async () => {
    const execGit = vi.fn().mockResolvedValue("def789\n");
    const agentOutput = [
      " Test Files  1 passed (1)",
      " Tests  5 passed (5)",
      " Duration  0.5s",
      "",
      "Follow-ups:",
      "- Add error handling tests",
    ].join("\n");

    const artifacts = await collectArtifactsFromWorkspace({
      workspacePath: "/tmp/workspace",
      agentOutput,
      execCommand: execGit,
    });

    expect(artifacts.patchRef).toBe("def789");
    expect(artifacts.verificationResults).toHaveLength(1);
    expect(artifacts.verificationResults[0].status).toBe("passed");
    expect(artifacts.followUps).toEqual(["Add error handling tests"]);
  });

  it("returns empty artifacts when no data available", async () => {
    const execGit = vi.fn().mockRejectedValue(new Error("fail"));
    const artifacts = await collectArtifactsFromWorkspace({
      workspacePath: "/tmp/workspace",
      agentOutput: "",
      execCommand: execGit,
    });

    expect(artifacts.patchRef).toBeUndefined();
    expect(artifacts.verificationResults).toEqual([]);
    expect(artifacts.followUps).toEqual([]);
    expect(artifacts.escalationReason).toBeUndefined();
  });
});
