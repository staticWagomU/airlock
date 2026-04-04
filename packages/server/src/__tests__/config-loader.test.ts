import { afterEach, describe, expect, it, vi } from "vitest";
import { loadConfig, loadConfigFromEnv } from "../config-loader.js";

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
    expect(config.ambientStorePath).toBeUndefined();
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

  it("maps ambient store path from env", () => {
    const config = loadConfigFromEnv({
      ...requiredEnv,
      SYMPHONY_AMBIENT_STORE_PATH: "/tmp/ambient.sqlite",
    });
    expect(config.ambientStorePath).toBe("/tmp/ambient.sqlite");
  });

  it("maps connector config store path from env", () => {
    const config = loadConfigFromEnv({
      ...requiredEnv,
      SYMPHONY_CONNECTOR_CONFIG_STORE_PATH: "/tmp/connectors.sqlite",
    });
    expect(config.connectorConfigStorePath).toBe("/tmp/connectors.sqlite");
  });

  it("maps read-only connector data dir from env", () => {
    const config = loadConfigFromEnv({
      ...requiredEnv,
      SYMPHONY_READ_ONLY_CONNECTOR_DATA_DIR: "/tmp/connector-data",
    });
    expect(config.readOnlyConnectorDataDir).toBe("/tmp/connector-data");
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

  it("SYMPHONY_OPENAI_API_KEY falls back to codex.apiKey and triage.openaiApiKey", () => {
    const config = loadConfigFromEnv({
      ...requiredEnv,
      SYMPHONY_OPENAI_API_KEY: "sk-unified",
    });
    expect(config.codex?.apiKey).toBe("sk-unified");
    expect(config.triage?.openaiApiKey).toBe("sk-unified");
  });

  it("SYMPHONY_OPENAI_API_KEY does not overwrite existing codex/triage keys", () => {
    const config = loadConfigFromEnv({
      ...requiredEnv,
      SYMPHONY_CODEX_API_KEY: "sk-codex-specific",
      SYMPHONY_TRIAGE_API_KEY: "sk-triage-specific",
      SYMPHONY_OPENAI_API_KEY: "sk-unified",
    });
    // Specific keys were set first, so unified key should not overwrite
    expect(config.codex?.apiKey).toBe("sk-codex-specific");
    expect(config.triage?.openaiApiKey).toBe("sk-triage-specific");
  });

  it("loads executionProfiles from SYMPHONY_EXECUTION_PROFILES JSON env var", () => {
    const profiles = [
      { profileId: "ep-work", label: "Work", agentRunner: "claude-code" },
      { profileId: "ep-private", label: "Private", agentRunner: "codex" },
    ];
    const config = loadConfigFromEnv({
      ...requiredEnv,
      SYMPHONY_EXECUTION_PROFILES: JSON.stringify(profiles),
    });
    expect(config.executionProfiles).toEqual(profiles);
  });

  it("loads defaultExecutionProfileId from SYMPHONY_DEFAULT_EXECUTION_PROFILE_ID env var", () => {
    const config = loadConfigFromEnv({
      ...requiredEnv,
      SYMPHONY_DEFAULT_EXECUTION_PROFILE_ID: "ep-work",
    });
    expect(config.defaultExecutionProfileId).toBe("ep-work");
  });

  it("does not set executionProfiles when SYMPHONY_EXECUTION_PROFILES is absent", () => {
    const config = loadConfigFromEnv(requiredEnv);
    expect(config.executionProfiles).toBeUndefined();
  });

  it("does not set defaultExecutionProfileId when SYMPHONY_DEFAULT_EXECUTION_PROFILE_ID is absent", () => {
    const config = loadConfigFromEnv(requiredEnv);
    expect(config.defaultExecutionProfileId).toBeUndefined();
  });

  it("throws when SYMPHONY_EXECUTION_PROFILES contains invalid JSON", () => {
    expect(() =>
      loadConfigFromEnv({
        ...requiredEnv,
        SYMPHONY_EXECUTION_PROFILES: "not-valid-json{",
      }),
    ).toThrow("SYMPHONY_EXECUTION_PROFILES must be valid JSON");
  });

  it("SYMPHONY_USAGE_POLL_INTERVAL_MS sets usageMonitor config", () => {
    const config = loadConfigFromEnv({
      ...requiredEnv,
      SYMPHONY_USAGE_POLL_INTERVAL_MS: "60000",
    });
    expect(config.usageMonitor).toEqual({
      enabled: true,
      pollIntervalMs: 60000,
    });
  });

  it("does not set usageMonitor when SYMPHONY_USAGE_POLL_INTERVAL_MS is absent", () => {
    const config = loadConfigFromEnv(requiredEnv);
    expect(config.usageMonitor).toBeUndefined();
  });
});

describe("loadConfig", () => {
  const symphonyEnvKeys = [
    "SYMPHONY_INBOX_PATH",
    "SYMPHONY_TASKS_DIR",
    "SYMPHONY_WORKFLOW_PATH",
    "SYMPHONY_AMBIENT_STORE_PATH",
    "SYMPHONY_CONNECTOR_CONFIG_STORE_PATH",
    "SYMPHONY_READ_ONLY_CONNECTOR_DATA_DIR",
    "SYMPHONY_PORT",
    "SYMPHONY_AGENT_RUNNER",
    "SYMPHONY_CLAUDE_CLI_PATH",
    "SYMPHONY_CODEX_API_KEY",
    "SYMPHONY_CODEX_MODEL",
    "SYMPHONY_CODEX_BASE_URL",
    "SYMPHONY_TRIAGE_API_KEY",
    "SYMPHONY_TRIAGE_MODEL",
    "SYMPHONY_TRIAGE_BASE_URL",
  ] as const;

  const savedEnv: Record<string, string | undefined> = {};

  afterEach(() => {
    // Restore saved env vars
    for (const key of symphonyEnvKeys) {
      if (savedEnv[key] !== undefined) {
        process.env[key] = savedEnv[key];
      } else {
        delete process.env[key];
      }
    }
    vi.unstubAllEnvs();
  });

  it("returns config from CLI overrides alone when no env vars are set", () => {
    // Save and unset ALL SYMPHONY_* env vars
    for (const key of symphonyEnvKeys) {
      savedEnv[key] = process.env[key];
      delete process.env[key];
    }

    const config = loadConfig({
      inboxPath: "/tmp/inbox.txt",
      tasksDir: "/tmp/tasks",
      workflowPath: "/tmp/WORKFLOW.md",
      ambientStorePath: "/tmp/ambient.sqlite",
      connectorConfigStorePath: "/tmp/connectors.sqlite",
      readOnlyConnectorDataDir: "/tmp/connector-data",
    });

    expect(config.inboxPath).toBe("/tmp/inbox.txt");
    expect(config.tasksDir).toBe("/tmp/tasks");
    expect(config.workflowPath).toBe("/tmp/WORKFLOW.md");
    expect(config.ambientStorePath).toBe("/tmp/ambient.sqlite");
    expect(config.connectorConfigStorePath).toBe("/tmp/connectors.sqlite");
    expect(config.readOnlyConnectorDataDir).toBe("/tmp/connector-data");
  });

  it("CLI overrides take precedence over environment variables", () => {
    vi.stubEnv("SYMPHONY_INBOX_PATH", "/env/inbox.txt");
    vi.stubEnv("SYMPHONY_TASKS_DIR", "/env/tasks");
    vi.stubEnv("SYMPHONY_WORKFLOW_PATH", "/env/workflow.md");
    vi.stubEnv("SYMPHONY_PORT", "3000");
    vi.stubEnv("SYMPHONY_AGENT_RUNNER", "mock");

    const config = loadConfig({ port: 9999, agentRunner: "claude-code" });

    // CLI overrides win
    expect(config.port).toBe(9999);
    expect(config.agentRunner).toBe("claude-code");

    // Non-overridden values still come from env vars
    expect(config.inboxPath).toBe("/env/inbox.txt");
    expect(config.tasksDir).toBe("/env/tasks");
    expect(config.workflowPath).toBe("/env/workflow.md");
  });
});
