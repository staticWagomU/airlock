import type { ServerConfig } from "./index.js";
import { AGENT_RUNNER_TYPES } from "./index.js";

export interface CliOverrides {
  inboxPath?: string;
  tasksDir?: string;
  workflowPath?: string;
  ambientStorePath?: string;
  connectorConfigStorePath?: string;
  readOnlyConnectorDataDir?: string;
  port?: number;
  agentRunner?: string;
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
      workflowPath: process.env.SYMPHONY_WORKFLOW_PATH ?? "./WORKFLOW.md",
      ambientStorePath: process.env.SYMPHONY_AMBIENT_STORE_PATH,
      connectorConfigStorePath: process.env.SYMPHONY_CONNECTOR_CONFIG_STORE_PATH,
      readOnlyConnectorDataDir: process.env.SYMPHONY_READ_ONLY_CONNECTOR_DATA_DIR,
      port: process.env.SYMPHONY_PORT
        ? Number(process.env.SYMPHONY_PORT)
        : undefined,
      agentRunner: process.env.SYMPHONY_AGENT_RUNNER as
        | ServerConfig["agentRunner"]
        | undefined,
    };
  }

  if (!overrides) {
    // No CLI args — env must be complete, re-validate
    if (!envConfig.inboxPath)
      throw new Error(
        "SYMPHONY_INBOX_PATH is required (set env var or use --inbox)",
      );
    if (!envConfig.tasksDir)
      throw new Error(
        "SYMPHONY_TASKS_DIR is required (set env var or use --tasks-dir)",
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
    ...(overrides.port !== undefined && { port: overrides.port }),
    ...(overrides.agentRunner && {
      agentRunner: overrides.agentRunner as ServerConfig["agentRunner"],
    }),
  };

  // Validate required fields are present (from either env or CLI)
  if (!merged.inboxPath)
    throw new Error(
      "inboxPath is required (set SYMPHONY_INBOX_PATH or use --inbox)",
    );
  if (!merged.tasksDir)
    throw new Error(
      "tasksDir is required (set SYMPHONY_TASKS_DIR or use --tasks-dir)",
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
  const inboxPath = env.SYMPHONY_INBOX_PATH;
  const tasksDir = env.SYMPHONY_TASKS_DIR;

  if (!inboxPath) {
    throw new Error(
      "SYMPHONY_INBOX_PATH is required but was not set in the environment",
    );
  }
  if (!tasksDir) {
    throw new Error(
      "SYMPHONY_TASKS_DIR is required but was not set in the environment",
    );
  }

  const workflowPath = env.SYMPHONY_WORKFLOW_PATH ?? "./WORKFLOW.md";
  const port = env.SYMPHONY_PORT ? Number(env.SYMPHONY_PORT) : undefined;
  if (port !== undefined && Number.isNaN(port)) {
    throw new Error("SYMPHONY_PORT must be a valid number");
  }

  const rawRunner = env.SYMPHONY_AGENT_RUNNER;
  if (
    rawRunner &&
    !(AGENT_RUNNER_TYPES as readonly string[]).includes(rawRunner)
  ) {
    throw new Error(
      `SYMPHONY_AGENT_RUNNER must be one of: ${AGENT_RUNNER_TYPES.join(", ")} (got "${rawRunner}")`,
    );
  }
  const agentRunner = rawRunner as ServerConfig["agentRunner"];

  const config: ServerConfig = {
    inboxPath,
    tasksDir,
    workflowPath,
    ambientStorePath: env.SYMPHONY_AMBIENT_STORE_PATH,
    connectorConfigStorePath: env.SYMPHONY_CONNECTOR_CONFIG_STORE_PATH,
    readOnlyConnectorDataDir: env.SYMPHONY_READ_ONLY_CONNECTOR_DATA_DIR,
    port,
    agentRunner,
  };

  // ClaudeCode options
  if (env.SYMPHONY_CLAUDE_CLI_PATH) {
    config.claudeCode = { cliPath: env.SYMPHONY_CLAUDE_CLI_PATH };
  }

  // Codex options
  if (env.SYMPHONY_CODEX_API_KEY) {
    config.codex = {
      apiKey: env.SYMPHONY_CODEX_API_KEY,
      model: env.SYMPHONY_CODEX_MODEL,
      baseUrl: env.SYMPHONY_CODEX_BASE_URL,
    };
  }

  // Triage LLM options
  if (env.SYMPHONY_TRIAGE_API_KEY) {
    config.triage = {
      openaiApiKey: env.SYMPHONY_TRIAGE_API_KEY,
      model: env.SYMPHONY_TRIAGE_MODEL,
      baseUrl: env.SYMPHONY_TRIAGE_BASE_URL,
    };
  }

  // Unified OpenAI API key (backward-compatible fallback to codex + triage)
  if (env.SYMPHONY_OPENAI_API_KEY) {
    if (!config.codex) config.codex = {};
    if (!config.codex.apiKey)
      config.codex.apiKey = env.SYMPHONY_OPENAI_API_KEY;

    if (!config.triage) config.triage = {};
    if (!config.triage.openaiApiKey)
      config.triage.openaiApiKey = env.SYMPHONY_OPENAI_API_KEY;
  }

  // Execution Profiles (JSON array from env)
  const executionProfilesJson = env.SYMPHONY_EXECUTION_PROFILES;
  if (executionProfilesJson) {
    try {
      config.executionProfiles = JSON.parse(executionProfilesJson);
    } catch {
      throw new Error("SYMPHONY_EXECUTION_PROFILES must be valid JSON");
    }
  }

  // Default Execution Profile ID
  const defaultExecutionProfileId = env.SYMPHONY_DEFAULT_EXECUTION_PROFILE_ID;
  if (defaultExecutionProfileId) {
    config.defaultExecutionProfileId = defaultExecutionProfileId;
  }

  // Usage Monitor
  if (env.SYMPHONY_USAGE_POLL_INTERVAL_MS) {
    const pollIntervalMs = Number.parseInt(
      env.SYMPHONY_USAGE_POLL_INTERVAL_MS,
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
