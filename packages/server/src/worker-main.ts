#!/usr/bin/env node
/**
 * Airlock Worker CLI
 * Connects to an Orchestrator as a remote worker and executes assigned tasks.
 */
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { parseArgs } from "node:util";
import type { AgentRunner } from "@airlock/shared";
import { MockAgentRunner } from "./agent-runner-mock.js";
import { ClaudeCodeRunner } from "./claude-code-runner.js";
import { CodexCliRunner } from "./codex-cli-runner.js";
import { WorkerClient } from "./worker-client.js";

// Read version from package.json
const __dirname = dirname(fileURLToPath(import.meta.url));
const pkg = JSON.parse(
  readFileSync(join(__dirname, "..", "package.json"), "utf-8"),
);

function printHelp(): void {
  console.log(
    `
airlock-worker - Airlock Remote Worker

Usage: airlock-worker [options]

Options:
  --server <url>          Orchestrator WebSocket URL (env: AIRLOCK_SERVER_URL)
  --hostname <name>       Worker hostname (env: AIRLOCK_HOSTNAME)
  --agent-runner <type>   Agent runner type: mock|claude-code|codex-cli (env: AIRLOCK_AGENT_RUNNER, default: mock)
  --network <mode>        Worker network capability: none|limited|normal (env: AIRLOCK_WORKER_NETWORK, default: normal)
  --git <mode>            Worker git capability: read_only|branch_write (env: AIRLOCK_WORKER_GIT, default: branch_write)
  --filesystem <mode>     Worker filesystem capability: read_only|workspace_write (env: AIRLOCK_WORKER_FILESYSTEM, default: workspace_write)
  --max-concurrent <n>    Max concurrent tasks (env: AIRLOCK_MAX_CONCURRENT, default: 2)
  --workspace-root <path> Root directory for workspaces (env: AIRLOCK_WORKSPACE_ROOT, default: ./workspaces)
  -h, --help              Show this help
  -v, --version           Show version

Environment variables override defaults. CLI arguments override environment variables.
  `.trim(),
  );
}

function printVersion(): void {
  console.log(pkg.version);
}

function createWorkerAgentRunner(type: string): AgentRunner {
  switch (type) {
    case "claude-code": {
      // Filter process.env to Record<string, string> (drop undefined values)
      const env: Record<string, string> = {};
      for (const [key, value] of Object.entries(process.env)) {
        if (value !== undefined) {
          env[key] = value;
        }
      }
      return new ClaudeCodeRunner({
        cliPath: process.env.AIRLOCK_CLAUDE_CLI_PATH,
        env,
      });
    }
    case "codex-cli": {
      const env: Record<string, string> = {};
      for (const [key, value] of Object.entries(process.env)) {
        if (value !== undefined) {
          env[key] = value;
        }
      }
      return new CodexCliRunner({
        cliPath: process.env.AIRLOCK_CODEX_CLI_PATH,
        env,
      });
    }
    default:
      return new MockAgentRunner();
  }
}

async function main(): Promise<void> {
  let values: ReturnType<typeof parseArgs>["values"];
  try {
    ({ values } = parseArgs({
      options: {
        server: { type: "string" },
        hostname: { type: "string" },
        "agent-runner": { type: "string" },
        network: { type: "string" },
        git: { type: "string" },
        filesystem: { type: "string" },
        "max-concurrent": { type: "string" },
        "workspace-root": { type: "string" },
        help: { type: "boolean", short: "h" },
        version: { type: "boolean", short: "v" },
      },
      strict: true,
    }));
  } catch (err) {
    console.error(`Error: ${err instanceof Error ? err.message : String(err)}`);
    process.exit(1);
  }

  if (values.help) {
    printHelp();
    process.exit(0);
  }

  if (values.version) {
    printVersion();
    process.exit(0);
  }

  // Resolve config from CLI args and env vars (CLI takes priority)
  const serverUrl =
    (values.server as string | undefined) ?? process.env.AIRLOCK_SERVER_URL;
  if (!serverUrl) {
    console.error("Error: --server <url> or AIRLOCK_SERVER_URL is required");
    process.exit(1);
  }

  const hostname =
    (values.hostname as string | undefined) ?? process.env.AIRLOCK_HOSTNAME;
  if (!hostname) {
    console.error("Error: --hostname <name> or AIRLOCK_HOSTNAME is required");
    process.exit(1);
  }

  const runnerType =
    (values["agent-runner"] as string | undefined) ??
    process.env.AIRLOCK_AGENT_RUNNER ??
    "mock";
  const maxConcurrent = Number.parseInt(
    (values["max-concurrent"] as string | undefined) ??
      process.env.AIRLOCK_MAX_CONCURRENT ??
      "2",
    10,
  );
  const workspaceRoot =
    (values["workspace-root"] as string | undefined) ??
    process.env.AIRLOCK_WORKSPACE_ROOT ??
    "./workspaces";
  const networkCapability =
    (values.network as string | undefined) ??
    process.env.AIRLOCK_WORKER_NETWORK ??
    "normal";
  const gitCapability =
    (values.git as string | undefined) ??
    process.env.AIRLOCK_WORKER_GIT ??
    "branch_write";
  const filesystemCapability =
    (values.filesystem as string | undefined) ??
    process.env.AIRLOCK_WORKER_FILESYSTEM ??
    "workspace_write";

  // Create agent runner based on type
  const agentRunner = createWorkerAgentRunner(runnerType);

  const client = new WorkerClient({
    serverUrl,
    hostname,
    capabilities: [
      runnerType,
      `network:${networkCapability}`,
      `git:${gitCapability}`,
      `filesystem:${filesystemCapability}`,
    ],
    maxConcurrent,
    agentRunner,
    workspaceRoot,
  });

  // Event logging
  client.on("connected", () =>
    console.log(`[worker] Connected to ${serverUrl}`),
  );
  client.on("registered", ({ workerId }: { workerId: string }) =>
    console.log(`[worker] Registered as ${workerId}`),
  );
  client.on("disconnected", () => console.log("[worker] Disconnected"));
  client.on(
    "reconnecting",
    ({ attempt, delay }: { attempt: number; delay: number }) =>
      console.log(
        `[worker] Reconnecting (attempt ${attempt}, delay ${delay}ms)`,
      ),
  );
  client.on("error", (err: unknown) => console.error("[worker] Error:", err));

  // Graceful shutdown
  const shutdown = async () => {
    console.log("[worker] Shutting down...");
    await client.disconnect();
    process.exit(0);
  };
  process.on("SIGINT", shutdown);
  process.on("SIGTERM", shutdown);

  // Connect
  console.log(
    `[worker] Connecting to ${serverUrl} as "${hostname}" (runner: ${runnerType}, max: ${maxConcurrent})...`,
  );
  console.log(`[worker] Workspace root: ${workspaceRoot}`);
  await client.connect();
}

main().catch((error) => {
  console.error("[worker] Fatal error:", error);
  process.exit(1);
});
