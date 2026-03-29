import type { ServerConfig } from "./index.js";
import { AGENT_RUNNER_TYPES } from "./index.js";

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

  return config;
}
