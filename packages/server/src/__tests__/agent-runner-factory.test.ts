import { describe, expect, it } from "vitest";
import { createAgentRunnerWithDeps } from "../agent-runner-factory.js";
import { ClaudeCodeRunner } from "../claude-code-runner.js";
import { CodexCliRunner } from "../codex-cli-runner.js";
import { CodexRunner } from "../codex-runner.js";
import type { CredentialResolver } from "../llm-auth/credential-resolver.js";

const emptyCredentialResolver: CredentialResolver = {
  resolve: () => undefined,
};

describe("createAgentRunnerWithDeps", () => {
  it("creates a CodexCliRunner for codex-cli", () => {
    const runner = createAgentRunnerWithDeps({
      credentialResolver: emptyCredentialResolver,
      config: {
        agentRunner: "codex-cli",
        codexCli: { cliPath: "/usr/local/bin/codex" },
      },
    });

    expect(runner).toBeInstanceOf(CodexCliRunner);
  });

  it("keeps the API based codex runner separate from codex-cli", () => {
    const runner = createAgentRunnerWithDeps({
      credentialResolver: emptyCredentialResolver,
      config: { agentRunner: "codex" },
    });

    expect(runner).toBeInstanceOf(CodexRunner);
    expect(runner).not.toBeInstanceOf(CodexCliRunner);
  });

  it("still creates ClaudeCodeRunner for claude-code", () => {
    const runner = createAgentRunnerWithDeps({
      credentialResolver: emptyCredentialResolver,
      config: { agentRunner: "claude-code" },
    });

    expect(runner).toBeInstanceOf(ClaudeCodeRunner);
  });
});
