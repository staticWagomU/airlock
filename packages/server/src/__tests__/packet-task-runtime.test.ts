import { describe, expect, it } from "vitest";
import {
  buildPacketPolicySummary,
  isPacketBackedTask,
  parsePacketTaskRuntimeHints,
} from "../packet-task-runtime.js";

describe("packet-task-runtime", () => {
  it("detects packet-backed tasks", () => {
    expect(
      isPacketBackedTask({ source_line: "[packet:packet-1] Investigate repo" }),
    ).toBe(true);
    expect(isPacketBackedTask({ source_line: "Plain task" })).toBe(false);
  });

  it("parses filesystem and output hints from task body", () => {
    const hints = parsePacketTaskRuntimeHints(
      [
        "## Permissions",
        "",
        "- filesystem: read_only",
        "- network: limited",
        "- git: read_only",
        "- external_comms: forbidden",
        "",
        "## Allowed Tools",
        "",
        "- codex",
        "- shell",
        "",
        "## Required Outputs",
        "",
        "- require_patch: false",
        "- require_summary: true",
        "- require_test_results: true",
      ].join("\n"),
    );

    expect(hints.filesystem).toBe("read_only");
    expect(hints.network).toBe("limited");
    expect(hints.git).toBe("read_only");
    expect(hints.externalComms).toBe("forbidden");
    expect(hints.allowedTools).toEqual(["codex", "shell"]);
    expect(hints.outputs).toEqual({
      requirePatch: false,
      requireSummary: true,
      requireTestResults: true,
    });
  });

  it("parses executionProfileRef from markdown body", () => {
    const hints = parsePacketTaskRuntimeHints(
      [
        "## Permissions",
        "",
        "- filesystem: workspace_write",
        "- execution_profile_ref: profile-work-default",
      ].join("\n"),
    );
    expect(hints.executionProfileRef).toBe("profile-work-default");
  });

  it("parses credentialScopeRef from markdown body", () => {
    const hints = parsePacketTaskRuntimeHints(
      [
        "## Permissions",
        "",
        "- filesystem: read_only",
        "- credential_scope_ref: scope-github-work",
      ].join("\n"),
    );
    expect(hints.credentialScopeRef).toBe("scope-github-work");
  });

  it("returns undefined when executionProfileRef and credentialScopeRef are not present", () => {
    const hints = parsePacketTaskRuntimeHints(
      [
        "## Permissions",
        "",
        "- filesystem: read_only",
        "- network: none",
      ].join("\n"),
    );
    expect(hints.executionProfileRef).toBeUndefined();
    expect(hints.credentialScopeRef).toBeUndefined();
  });

  it("parses both executionProfileRef and credentialScopeRef from same body", () => {
    const hints = parsePacketTaskRuntimeHints(
      [
        "## Permissions",
        "",
        "- filesystem: workspace_write",
        "- network: limited",
        "- git: branch_write",
        "- external_comms: forbidden",
        "- execution_profile_ref: ep-private",
        "- credential_scope_ref: cs-personal",
        "",
        "## Allowed Tools",
        "",
        "- claude_code",
      ].join("\n"),
    );
    expect(hints.executionProfileRef).toBe("ep-private");
    expect(hints.credentialScopeRef).toBe("cs-personal");
    expect(hints.filesystem).toBe("workspace_write");
    expect(hints.allowedTools).toEqual(["claude_code"]);
  });

  it("builds a concise packet policy summary", () => {
    const summary = buildPacketPolicySummary({
      body: "",
      filesystem: "read_only",
      network: "limited",
      git: "read_only",
      externalComms: "forbidden",
      allowedTools: ["codex", "shell"],
      outputs: {
        requirePatch: false,
        requireSummary: true,
        requireTestResults: true,
      },
    });

    expect(summary).toContain("filesystem: read_only");
    expect(summary).toContain("allowed_tools: codex, shell");
    expect(summary).toContain("required_outputs: patch=false");
  });
});
