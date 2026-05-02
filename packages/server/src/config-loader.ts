import type { ServerConfig } from "./index.js";
import { AGENT_RUNNER_TYPES } from "./index.js";

export interface CliOverrides {
  inboxPath?: string;
  tasksDir?: string;
  workflowPath?: string;
  ambientStorePath?: string;
  connectorConfigStorePath?: string;
  readOnlyConnectorDataDir?: string;
  host?: string;
  port?: number;
  agentRunner?: string;
  codexCliPath?: string;
}

/**
 * Load ServerConfig by merging env vars with optional CLI overrides.
 * CLI overrides take precedence over environment variables.
 */
export function loadConfig(overrides?: CliOverrides): ServerConfig {
  // Try loading env vars, but don't throw yet — CLI args might fill the gaps
  let envConfig: ServerConfig;
  try {
    envConfig = loadConfigFromEnv();
  } catch {
    // Env vars incomplete — start with defaults, CLI overrides must fill required fields
    envConfig = {
      inboxPath: "",
      tasksDir: "",
      workflowPath: process.env.AIRLOCK_WORKFLOW_PATH ?? "./WORKFLOW.md",
      ambientStorePath: process.env.AIRLOCK_AMBIENT_STORE_PATH,
      connectorConfigStorePath: process.env.AIRLOCK_CONNECTOR_CONFIG_STORE_PATH,
      readOnlyConnectorDataDir:
        process.env.AIRLOCK_READ_ONLY_CONNECTOR_DATA_DIR,
      host: process.env.AIRLOCK_HOST,
      port: process.env.AIRLOCK_PORT
        ? Number(process.env.AIRLOCK_PORT)
        : undefined,
      agentRunner: process.env.AIRLOCK_AGENT_RUNNER as
        | ServerConfig["agentRunner"]
        | undefined,
      codexCli:
        process.env.AIRLOCK_CODEX_CLI_PATH || process.env.AIRLOCK_CODEX_CLI_ARGS
          ? {
              ...(process.env.AIRLOCK_CODEX_CLI_PATH
                ? { cliPath: process.env.AIRLOCK_CODEX_CLI_PATH }
                : {}),
              ...(process.env.AIRLOCK_CODEX_CLI_ARGS
                ? {
                    extraArgs: parseCodexCliArgs(
                      process.env.AIRLOCK_CODEX_CLI_ARGS,
                    ),
                  }
                : {}),
            }
          : undefined,
    };
  }

  if (!overrides) {
    // No CLI args — env must be complete, re-validate
    if (!envConfig.inboxPath)
      throw new Error(
        "AIRLOCK_INBOX_PATH is required (set env var or use --inbox)",
      );
    if (!envConfig.tasksDir)
      throw new Error(
        "AIRLOCK_TASKS_DIR is required (set env var or use --tasks-dir)",
      );
    return envConfig;
  }

  const merged: ServerConfig = {
    ...envConfig,
    ...(overrides.inboxPath && { inboxPath: overrides.inboxPath }),
    ...(overrides.tasksDir && { tasksDir: overrides.tasksDir }),
    ...(overrides.workflowPath && { workflowPath: overrides.workflowPath }),
    ...(overrides.ambientStorePath && {
      ambientStorePath: overrides.ambientStorePath,
    }),
    ...(overrides.connectorConfigStorePath && {
      connectorConfigStorePath: overrides.connectorConfigStorePath,
    }),
    ...(overrides.readOnlyConnectorDataDir && {
      readOnlyConnectorDataDir: overrides.readOnlyConnectorDataDir,
    }),
    ...(overrides.host && { host: overrides.host }),
    ...(overrides.port !== undefined && { port: overrides.port }),
    ...(overrides.agentRunner && {
      agentRunner: overrides.agentRunner as ServerConfig["agentRunner"],
    }),
    ...(overrides.codexCliPath && {
      codexCli: {
        ...(envConfig.codexCli ?? {}),
        cliPath: overrides.codexCliPath,
      },
    }),
  };

  // Validate required fields are present (from either env or CLI)
  if (!merged.inboxPath)
    throw new Error(
      "inboxPath is required (set AIRLOCK_INBOX_PATH or use --inbox)",
    );
  if (!merged.tasksDir)
    throw new Error(
      "tasksDir is required (set AIRLOCK_TASKS_DIR or use --tasks-dir)",
    );

  return merged;
}

/**
 * Load ServerConfig from environment variables.
 *
 * Accepts an optional `env` record so callers can inject a custom
 * environment (useful for testing).  Throws on validation failure
 * instead of calling process.exit, making the function safe to use
 * from test code.
 */
export function loadConfigFromEnv(
  env: Record<string, string | undefined> = process.env,
): ServerConfig {
  const inboxPath = env.AIRLOCK_INBOX_PATH;
  const tasksDir = env.AIRLOCK_TASKS_DIR;

  if (!inboxPath) {
    throw new Error(
      "AIRLOCK_INBOX_PATH is required but was not set in the environment",
    );
  }
  if (!tasksDir) {
    throw new Error(
      "AIRLOCK_TASKS_DIR is required but was not set in the environment",
    );
  }

  const workflowPath = env.AIRLOCK_WORKFLOW_PATH ?? "./WORKFLOW.md";
  const host = env.AIRLOCK_HOST;
  const port = env.AIRLOCK_PORT ? Number(env.AIRLOCK_PORT) : undefined;
  if (port !== undefined && Number.isNaN(port)) {
    throw new Error("AIRLOCK_PORT must be a valid number");
  }

  const rawRunner = env.AIRLOCK_AGENT_RUNNER;
  if (
    rawRunner &&
    !(AGENT_RUNNER_TYPES as readonly string[]).includes(rawRunner)
  ) {
    throw new Error(
      `AIRLOCK_AGENT_RUNNER must be one of: ${AGENT_RUNNER_TYPES.join(", ")} (got "${rawRunner}")`,
    );
  }
  const agentRunner = rawRunner as ServerConfig["agentRunner"];

  const config: ServerConfig = {
    inboxPath,
    tasksDir,
    workflowPath,
    ambientStorePath: env.AIRLOCK_AMBIENT_STORE_PATH,
    connectorConfigStorePath: env.AIRLOCK_CONNECTOR_CONFIG_STORE_PATH,
    readOnlyConnectorDataDir: env.AIRLOCK_READ_ONLY_CONNECTOR_DATA_DIR,
    host,
    port,
    agentRunner,
  };

  // ClaudeCode options
  if (env.AIRLOCK_CLAUDE_CLI_PATH) {
    config.claudeCode = { cliPath: env.AIRLOCK_CLAUDE_CLI_PATH };
  }

  if (env.AIRLOCK_CODEX_CLI_PATH || env.AIRLOCK_CODEX_CLI_ARGS) {
    config.codexCli = {
      ...(env.AIRLOCK_CODEX_CLI_PATH
        ? { cliPath: env.AIRLOCK_CODEX_CLI_PATH }
        : {}),
      ...(env.AIRLOCK_CODEX_CLI_ARGS
        ? { extraArgs: parseCodexCliArgs(env.AIRLOCK_CODEX_CLI_ARGS) }
        : {}),
    };
  }

  // Codex options
  if (env.AIRLOCK_CODEX_API_KEY) {
    config.codex = {
      apiKey: env.AIRLOCK_CODEX_API_KEY,
      model: env.AIRLOCK_CODEX_MODEL,
      baseUrl: env.AIRLOCK_CODEX_BASE_URL,
    };
  }

  // Triage LLM options
  if (env.AIRLOCK_TRIAGE_API_KEY) {
    config.triage = {
      openaiApiKey: env.AIRLOCK_TRIAGE_API_KEY,
      model: env.AIRLOCK_TRIAGE_MODEL,
      baseUrl: env.AIRLOCK_TRIAGE_BASE_URL,
    };
  }

  // Unified OpenAI API key (backward-compatible fallback to codex + triage)
  if (env.AIRLOCK_OPENAI_API_KEY) {
    if (!config.codex) config.codex = {};
    if (!config.codex.apiKey) config.codex.apiKey = env.AIRLOCK_OPENAI_API_KEY;

    if (!config.triage) config.triage = {};
    if (!config.triage.openaiApiKey)
      config.triage.openaiApiKey = env.AIRLOCK_OPENAI_API_KEY;
  }

  // Execution Profiles (JSON array from env)
  const executionProfilesJson = env.AIRLOCK_EXECUTION_PROFILES;
  if (executionProfilesJson) {
    try {
      config.executionProfiles = JSON.parse(executionProfilesJson);
    } catch {
      throw new Error("AIRLOCK_EXECUTION_PROFILES must be valid JSON");
    }
  }

  // Default Execution Profile ID
  const defaultExecutionProfileId = env.AIRLOCK_DEFAULT_EXECUTION_PROFILE_ID;
  if (defaultExecutionProfileId) {
    config.defaultExecutionProfileId = defaultExecutionProfileId;
  }

  // Usage Monitor
  if (env.AIRLOCK_USAGE_POLL_INTERVAL_MS) {
    const pollIntervalMs = Number.parseInt(
      env.AIRLOCK_USAGE_POLL_INTERVAL_MS,
      10,
    );
    if (!Number.isNaN(pollIntervalMs)) {
      config.usageMonitor = {
        enabled: true,
        pollIntervalMs,
      };
    }
  }

  return config;
}

function parseCodexCliArgs(value: string): string[] {
  const trimmed = value.trim();
  if (!trimmed) return [];
  try {
    const parsed: unknown = JSON.parse(trimmed);
    if (
      Array.isArray(parsed) &&
      parsed.every((item): item is string => typeof item === "string")
    ) {
      return parsed;
    }
  } catch {
    // Fall through to a conservative whitespace split for simple flags.
  }
  return trimmed.split(/\s+/);
}
