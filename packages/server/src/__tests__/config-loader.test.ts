import { afterEach, describe, expect, it, vi } from "vitest";
import { loadConfig, loadConfigFromEnv } from "../config-loader.js";

describe("loadConfigFromEnv", () => {
  const requiredEnv = {
    AIRLOCK_INBOX_PATH: "/tmp/inbox.txt",
    AIRLOCK_TASKS_DIR: "/tmp/tasks",
  };

  it("throws when AIRLOCK_INBOX_PATH is missing", () => {
    expect(() =>
      loadConfigFromEnv({ AIRLOCK_TASKS_DIR: "/tmp/tasks" }),
    ).toThrow("AIRLOCK_INBOX_PATH");
  });

  it("throws when AIRLOCK_TASKS_DIR is missing", () => {
    expect(() =>
      loadConfigFromEnv({ AIRLOCK_INBOX_PATH: "/tmp/inbox.txt" }),
    ).toThrow("AIRLOCK_TASKS_DIR");
  });

  it("returns config with defaults for minimal env", () => {
    const config = loadConfigFromEnv(requiredEnv);
    expect(config.inboxPath).toBe("/tmp/inbox.txt");
    expect(config.tasksDir).toBe("/tmp/tasks");
    expect(config.workflowPath).toBe("./WORKFLOW.md");
    expect(config.ambientStorePath).toBeUndefined();
    expect(config.host).toBeUndefined();
    expect(config.port).toBeUndefined();
    expect(config.agentRunner).toBeUndefined();
  });

  it("parses host", () => {
    const config = loadConfigFromEnv({
      ...requiredEnv,
      AIRLOCK_HOST: "127.0.0.1",
    });
    expect(config.host).toBe("127.0.0.1");
  });

  it("parses port as number", () => {
    const config = loadConfigFromEnv({ ...requiredEnv, AIRLOCK_PORT: "8080" });
    expect(config.port).toBe(8080);
  });

  it("maps AIRLOCK_AGENT_RUNNER to agentRunner", () => {
    const config = loadConfigFromEnv({
      ...requiredEnv,
      AIRLOCK_AGENT_RUNNER: "claude-code",
    });
    expect(config.agentRunner).toBe("claude-code");
  });

  it("builds claudeCode options from env", () => {
    const config = loadConfigFromEnv({
      ...requiredEnv,
      AIRLOCK_CLAUDE_CLI_PATH: "/usr/local/bin/claude",
    });
    expect(config.claudeCode).toEqual({ cliPath: "/usr/local/bin/claude" });
  });

  it("builds codex options from env", () => {
    const config = loadConfigFromEnv({
      ...requiredEnv,
      AIRLOCK_CODEX_API_KEY: "sk-test",
      AIRLOCK_CODEX_MODEL: "codex-mini",
      AIRLOCK_CODEX_BASE_URL: "https://custom.api.com",
    });
    expect(config.codex).toEqual({
      apiKey: "sk-test",
      model: "codex-mini",
      baseUrl: "https://custom.api.com",
    });
  });

  it("builds codexCli options from env", () => {
    const config = loadConfigFromEnv({
      ...requiredEnv,
      AIRLOCK_CODEX_CLI_PATH: "/usr/local/bin/codex",
      AIRLOCK_CODEX_CLI_ARGS: '["--sandbox","workspace-write"]',
    });
    expect(config.codexCli).toEqual({
      cliPath: "/usr/local/bin/codex",
      extraArgs: ["--sandbox", "workspace-write"],
    });
  });

  it("parses simple AIRLOCK_CODEX_CLI_ARGS as whitespace-separated flags", () => {
    const config = loadConfigFromEnv({
      ...requiredEnv,
      AIRLOCK_CODEX_CLI_ARGS: "--sandbox workspace-write",
    });
    expect(config.codexCli?.extraArgs).toEqual([
      "--sandbox",
      "workspace-write",
    ]);
  });

  it("builds triage options from env", () => {
    const config = loadConfigFromEnv({
      ...requiredEnv,
      AIRLOCK_TRIAGE_API_KEY: "sk-triage",
      AIRLOCK_TRIAGE_MODEL: "gpt-4o",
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
      AIRLOCK_AMBIENT_STORE_PATH: "/tmp/ambient.sqlite",
    });
    expect(config.ambientStorePath).toBe("/tmp/ambient.sqlite");
  });

  it("maps connector config store path from env", () => {
    const config = loadConfigFromEnv({
      ...requiredEnv,
      AIRLOCK_CONNECTOR_CONFIG_STORE_PATH: "/tmp/connectors.sqlite",
    });
    expect(config.connectorConfigStorePath).toBe("/tmp/connectors.sqlite");
  });

  it("maps read-only connector data dir from env", () => {
    const config = loadConfigFromEnv({
      ...requiredEnv,
      AIRLOCK_READ_ONLY_CONNECTOR_DATA_DIR: "/tmp/connector-data",
    });
    expect(config.readOnlyConnectorDataDir).toBe("/tmp/connector-data");
  });

  it("does not set claudeCode when AIRLOCK_CLAUDE_CLI_PATH is absent", () => {
    const config = loadConfigFromEnv(requiredEnv);
    expect(config.claudeCode).toBeUndefined();
  });

  it("does not set codex when AIRLOCK_CODEX_API_KEY is absent", () => {
    const config = loadConfigFromEnv(requiredEnv);
    expect(config.codex).toBeUndefined();
  });

  it("does not set triage when AIRLOCK_TRIAGE_API_KEY is absent", () => {
    const config = loadConfigFromEnv(requiredEnv);
    expect(config.triage).toBeUndefined();
  });

  it("throws when AIRLOCK_PORT is not a valid number", () => {
    expect(() =>
      loadConfigFromEnv({ ...requiredEnv, AIRLOCK_PORT: "abc" }),
    ).toThrow("AIRLOCK_PORT");
  });

  it("throws when AIRLOCK_AGENT_RUNNER is invalid", () => {
    expect(() =>
      loadConfigFromEnv({ ...requiredEnv, AIRLOCK_AGENT_RUNNER: "invalid" }),
    ).toThrow("AIRLOCK_AGENT_RUNNER");
  });

  it("accepts all valid agent runner values", () => {
    for (const runner of ["mock", "claude-code", "codex", "codex-cli"]) {
      const config = loadConfigFromEnv({
        ...requiredEnv,
        AIRLOCK_AGENT_RUNNER: runner,
      });
      expect(config.agentRunner).toBe(runner);
    }
  });

  it("AIRLOCK_OPENAI_API_KEY falls back to codex.apiKey and triage.openaiApiKey", () => {
    const config = loadConfigFromEnv({
      ...requiredEnv,
      AIRLOCK_OPENAI_API_KEY: "sk-unified",
    });
    expect(config.codex?.apiKey).toBe("sk-unified");
    expect(config.triage?.openaiApiKey).toBe("sk-unified");
  });

  it("AIRLOCK_OPENAI_API_KEY does not overwrite existing codex/triage keys", () => {
    const config = loadConfigFromEnv({
      ...requiredEnv,
      AIRLOCK_CODEX_API_KEY: "sk-codex-specific",
      AIRLOCK_TRIAGE_API_KEY: "sk-triage-specific",
      AIRLOCK_OPENAI_API_KEY: "sk-unified",
    });
    // Specific keys were set first, so unified key should not overwrite
    expect(config.codex?.apiKey).toBe("sk-codex-specific");
    expect(config.triage?.openaiApiKey).toBe("sk-triage-specific");
  });

  it("loads executionProfiles from AIRLOCK_EXECUTION_PROFILES JSON env var", () => {
    const profiles = [
      { profileId: "ep-work", label: "Work", agentRunner: "claude-code" },
      { profileId: "ep-private", label: "Private", agentRunner: "codex" },
    ];
    const config = loadConfigFromEnv({
      ...requiredEnv,
      AIRLOCK_EXECUTION_PROFILES: JSON.stringify(profiles),
    });
    expect(config.executionProfiles).toEqual(profiles);
  });

  it("loads defaultExecutionProfileId from AIRLOCK_DEFAULT_EXECUTION_PROFILE_ID env var", () => {
    const config = loadConfigFromEnv({
      ...requiredEnv,
      AIRLOCK_DEFAULT_EXECUTION_PROFILE_ID: "ep-work",
    });
    expect(config.defaultExecutionProfileId).toBe("ep-work");
  });

  it("does not set executionProfiles when AIRLOCK_EXECUTION_PROFILES is absent", () => {
    const config = loadConfigFromEnv(requiredEnv);
    expect(config.executionProfiles).toBeUndefined();
  });

  it("does not set defaultExecutionProfileId when AIRLOCK_DEFAULT_EXECUTION_PROFILE_ID is absent", () => {
    const config = loadConfigFromEnv(requiredEnv);
    expect(config.defaultExecutionProfileId).toBeUndefined();
  });

  it("throws when AIRLOCK_EXECUTION_PROFILES contains invalid JSON", () => {
    expect(() =>
      loadConfigFromEnv({
        ...requiredEnv,
        AIRLOCK_EXECUTION_PROFILES: "not-valid-json{",
      }),
    ).toThrow("AIRLOCK_EXECUTION_PROFILES must be valid JSON");
  });

  it("AIRLOCK_USAGE_POLL_INTERVAL_MS sets usageMonitor config", () => {
    const config = loadConfigFromEnv({
      ...requiredEnv,
      AIRLOCK_USAGE_POLL_INTERVAL_MS: "60000",
    });
    expect(config.usageMonitor).toEqual({
      enabled: true,
      pollIntervalMs: 60000,
    });
  });

  it("does not set usageMonitor when AIRLOCK_USAGE_POLL_INTERVAL_MS is absent", () => {
    const config = loadConfigFromEnv(requiredEnv);
    expect(config.usageMonitor).toBeUndefined();
  });
});

describe("loadConfig", () => {
  const airlockEnvKeys = [
    "AIRLOCK_INBOX_PATH",
    "AIRLOCK_TASKS_DIR",
    "AIRLOCK_WORKFLOW_PATH",
    "AIRLOCK_AMBIENT_STORE_PATH",
    "AIRLOCK_CONNECTOR_CONFIG_STORE_PATH",
    "AIRLOCK_READ_ONLY_CONNECTOR_DATA_DIR",
    "AIRLOCK_HOST",
    "AIRLOCK_PORT",
    "AIRLOCK_AGENT_RUNNER",
    "AIRLOCK_CLAUDE_CLI_PATH",
    "AIRLOCK_CODEX_CLI_PATH",
    "AIRLOCK_CODEX_CLI_ARGS",
    "AIRLOCK_CODEX_API_KEY",
    "AIRLOCK_CODEX_MODEL",
    "AIRLOCK_CODEX_BASE_URL",
    "AIRLOCK_TRIAGE_API_KEY",
    "AIRLOCK_TRIAGE_MODEL",
    "AIRLOCK_TRIAGE_BASE_URL",
  ] as const;

  const savedEnv: Record<string, string | undefined> = {};

  afterEach(() => {
    // Restore saved env vars
    for (const key of airlockEnvKeys) {
      if (savedEnv[key] !== undefined) {
        process.env[key] = savedEnv[key];
      } else {
        delete process.env[key];
      }
    }
    vi.unstubAllEnvs();
  });

  it("returns config from CLI overrides alone when no env vars are set", () => {
    // Save and unset ALL AIRLOCK_* env vars
    for (const key of airlockEnvKeys) {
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
      host: "127.0.0.1",
      codexCliPath: "/opt/codex",
    });

    expect(config.inboxPath).toBe("/tmp/inbox.txt");
    expect(config.tasksDir).toBe("/tmp/tasks");
    expect(config.workflowPath).toBe("/tmp/WORKFLOW.md");
    expect(config.ambientStorePath).toBe("/tmp/ambient.sqlite");
    expect(config.connectorConfigStorePath).toBe("/tmp/connectors.sqlite");
    expect(config.readOnlyConnectorDataDir).toBe("/tmp/connector-data");
    expect(config.host).toBe("127.0.0.1");
    expect(config.codexCli?.cliPath).toBe("/opt/codex");
  });

  it("CLI overrides take precedence over environment variables", () => {
    vi.stubEnv("AIRLOCK_INBOX_PATH", "/env/inbox.txt");
    vi.stubEnv("AIRLOCK_TASKS_DIR", "/env/tasks");
    vi.stubEnv("AIRLOCK_WORKFLOW_PATH", "/env/workflow.md");
    vi.stubEnv("AIRLOCK_HOST", "0.0.0.0");
    vi.stubEnv("AIRLOCK_PORT", "3000");
    vi.stubEnv("AIRLOCK_AGENT_RUNNER", "mock");

    const config = loadConfig({
      host: "127.0.0.1",
      port: 9999,
      agentRunner: "claude-code",
    });

    // CLI overrides win
    expect(config.port).toBe(9999);
    expect(config.host).toBe("127.0.0.1");
    expect(config.agentRunner).toBe("claude-code");

    // Non-overridden values still come from env vars
    expect(config.inboxPath).toBe("/env/inbox.txt");
    expect(config.tasksDir).toBe("/env/tasks");
    expect(config.workflowPath).toBe("/env/workflow.md");
  });
});
