import { describe, expect, it } from "vitest";
import { loadConfigFromEnv } from "../config-loader.js";

describe("loadConfigFromEnv", () => {
  const requiredEnv = {
    SYMPHONY_INBOX_PATH: "/tmp/inbox.txt",
    SYMPHONY_TASKS_DIR: "/tmp/tasks",
  };

  it("throws when SYMPHONY_INBOX_PATH is missing", () => {
    expect(() =>
      loadConfigFromEnv({ SYMPHONY_TASKS_DIR: "/tmp/tasks" }),
    ).toThrow("SYMPHONY_INBOX_PATH");
  });

  it("throws when SYMPHONY_TASKS_DIR is missing", () => {
    expect(() =>
      loadConfigFromEnv({ SYMPHONY_INBOX_PATH: "/tmp/inbox.txt" }),
    ).toThrow("SYMPHONY_TASKS_DIR");
  });

  it("returns config with defaults for minimal env", () => {
    const config = loadConfigFromEnv(requiredEnv);
    expect(config.inboxPath).toBe("/tmp/inbox.txt");
    expect(config.tasksDir).toBe("/tmp/tasks");
    expect(config.workflowPath).toBe("./WORKFLOW.md");
    expect(config.port).toBeUndefined();
    expect(config.agentRunner).toBeUndefined();
  });

  it("parses port as number", () => {
    const config = loadConfigFromEnv({ ...requiredEnv, SYMPHONY_PORT: "8080" });
    expect(config.port).toBe(8080);
  });

  it("maps SYMPHONY_AGENT_RUNNER to agentRunner", () => {
    const config = loadConfigFromEnv({
      ...requiredEnv,
      SYMPHONY_AGENT_RUNNER: "claude-code",
    });
    expect(config.agentRunner).toBe("claude-code");
  });

  it("builds claudeCode options from env", () => {
    const config = loadConfigFromEnv({
      ...requiredEnv,
      SYMPHONY_CLAUDE_CLI_PATH: "/usr/local/bin/claude",
    });
    expect(config.claudeCode).toEqual({ cliPath: "/usr/local/bin/claude" });
  });

  it("builds codex options from env", () => {
    const config = loadConfigFromEnv({
      ...requiredEnv,
      SYMPHONY_CODEX_API_KEY: "sk-test",
      SYMPHONY_CODEX_MODEL: "codex-mini",
      SYMPHONY_CODEX_BASE_URL: "https://custom.api.com",
    });
    expect(config.codex).toEqual({
      apiKey: "sk-test",
      model: "codex-mini",
      baseUrl: "https://custom.api.com",
    });
  });

  it("builds triage options from env", () => {
    const config = loadConfigFromEnv({
      ...requiredEnv,
      SYMPHONY_TRIAGE_API_KEY: "sk-triage",
      SYMPHONY_TRIAGE_MODEL: "gpt-4o",
    });
    expect(config.triage).toEqual({
      openaiApiKey: "sk-triage",
      model: "gpt-4o",
      baseUrl: undefined,
    });
  });

  it("does not set claudeCode when SYMPHONY_CLAUDE_CLI_PATH is absent", () => {
    const config = loadConfigFromEnv(requiredEnv);
    expect(config.claudeCode).toBeUndefined();
  });

  it("does not set codex when SYMPHONY_CODEX_API_KEY is absent", () => {
    const config = loadConfigFromEnv(requiredEnv);
    expect(config.codex).toBeUndefined();
  });

  it("does not set triage when SYMPHONY_TRIAGE_API_KEY is absent", () => {
    const config = loadConfigFromEnv(requiredEnv);
    expect(config.triage).toBeUndefined();
  });

  it("throws when SYMPHONY_PORT is not a valid number", () => {
    expect(() =>
      loadConfigFromEnv({ ...requiredEnv, SYMPHONY_PORT: "abc" }),
    ).toThrow("SYMPHONY_PORT");
  });

  it("throws when SYMPHONY_AGENT_RUNNER is invalid", () => {
    expect(() =>
      loadConfigFromEnv({ ...requiredEnv, SYMPHONY_AGENT_RUNNER: "invalid" }),
    ).toThrow("SYMPHONY_AGENT_RUNNER");
  });

  it("accepts all valid agent runner values", () => {
    for (const runner of ["mock", "claude-code", "codex"]) {
      const config = loadConfigFromEnv({
        ...requiredEnv,
        SYMPHONY_AGENT_RUNNER: runner,
      });
      expect(config.agentRunner).toBe(runner);
    }
  });
});
