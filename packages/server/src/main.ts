#!/usr/bin/env node
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { parseArgs } from "node:util";
import { loadConfig } from "./config-loader.js";
import { createServer } from "./index.js";

// Read version from package.json
const __dirname = dirname(fileURLToPath(import.meta.url));
const pkg = JSON.parse(
  readFileSync(join(__dirname, "..", "package.json"), "utf-8"),
);

let values: ReturnType<typeof parseArgs>["values"];
try {
  ({ values } = parseArgs({
    options: {
      help: { type: "boolean", short: "h" },
      version: { type: "boolean", short: "v" },
      inbox: { type: "string" },
      "tasks-dir": { type: "string" },
      workflow: { type: "string" },
      "ambient-store": { type: "string" },
      "connector-config-store": { type: "string" },
      "read-only-connector-data": { type: "string" },
      host: { type: "string" },
      port: { type: "string", short: "p" },
      "agent-runner": { type: "string" },
      "codex-cli-path": { type: "string" },
    },
    strict: true,
  }));
} catch (err) {
  console.error(`Error: ${err instanceof Error ? err.message : String(err)}`);
  process.exit(1);
}

if (values.help) {
  console.log(
    `
Airlock — Personal Ambient Coding Orchestrator

Usage: airlock [options]

Options:
  -h, --help           Show this help message
  -v, --version        Show version
  --inbox <path>       Path to inbox.txt (env: AIRLOCK_INBOX_PATH)
  --tasks-dir <path>   Path to tasks directory (env: AIRLOCK_TASKS_DIR)
  --workflow <path>    Path to WORKFLOW.md (env: AIRLOCK_WORKFLOW_PATH)
  --ambient-store <path> Path to ambient store sqlite (env: AIRLOCK_AMBIENT_STORE_PATH)
  --connector-config-store <path> Path to connector config sqlite (env: AIRLOCK_CONNECTOR_CONFIG_STORE_PATH)
  --read-only-connector-data <dir> Path to directory of <connector>.json files (env: AIRLOCK_READ_ONLY_CONNECTOR_DATA_DIR)
  --host <host>        Server bind host (env: AIRLOCK_HOST, default: 127.0.0.1)
  -p, --port <number>  Server port (env: AIRLOCK_PORT, default: 3000)
  --agent-runner <type> Agent runner: mock|claude-code|codex|codex-cli (env: AIRLOCK_AGENT_RUNNER)
  --codex-cli-path <path> Path to codex CLI for codex-cli runner (env: AIRLOCK_CODEX_CLI_PATH)

Environment variables override defaults. CLI arguments override environment variables.
  `.trim(),
  );
  process.exit(0);
}

if (values.version) {
  console.log(pkg.version);
  process.exit(0);
}

// Build config: env vars → CLI overrides
let config: ReturnType<typeof loadConfig>;
try {
  config = loadConfig({
    inboxPath: values.inbox as string | undefined,
    tasksDir: values["tasks-dir"] as string | undefined,
    workflowPath: values.workflow as string | undefined,
    ambientStorePath: values["ambient-store"] as string | undefined,
    connectorConfigStorePath: values["connector-config-store"] as
      | string
      | undefined,
    readOnlyConnectorDataDir: values["read-only-connector-data"] as
      | string
      | undefined,
    host: values.host as string | undefined,
    port: values.port ? Number(values.port as string) : undefined,
    agentRunner: values["agent-runner"] as string | undefined,
    codexCliPath: values["codex-cli-path"] as string | undefined,
  });
} catch (err) {
  console.error(`Error: ${err instanceof Error ? err.message : String(err)}`);
  process.exit(1);
}

const server = createServer(config);

// Graceful shutdown
function shutdown() {
  console.log("\nShutting down Airlock server...");
  server
    .stop()
    .then(() => {
      console.log("Server stopped.");
      process.exit(0);
    })
    .catch((err) => {
      console.error("Error during shutdown:", err);
      process.exit(1);
    });
}

process.on("SIGINT", shutdown);
process.on("SIGTERM", shutdown);

// Start
server
  .start()
  .then(() => {
    console.log(
      `Airlock server started on ${config.host ?? "127.0.0.1"}:${config.port ?? 3000}`,
    );
    console.log(`  Agent Runner: ${config.agentRunner ?? "mock"}`);
    console.log(
      `  Triage LLM: ${config.triage?.openaiApiKey ? "OpenAI" : "rule-based"}`,
    );
    console.log(`  Inbox: ${config.inboxPath}`);
    console.log(`  Tasks: ${config.tasksDir}`);
    console.log(`  Workflow: ${config.workflowPath}`);
    console.log(`  Ambient Store: ${config.ambientStorePath ?? "(default)"}`);
    console.log(
      `  Connector Config Store: ${config.connectorConfigStorePath ?? "(default)"}`,
    );
    console.log(
      `  Read-only Connector Data: ${config.readOnlyConnectorDataDir ?? "(mock)"}`,
    );
  })
  .catch((err) => {
    console.error("Failed to start Airlock server:", err);
    process.exit(1);
  });
