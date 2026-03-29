#!/usr/bin/env node
import { loadConfigFromEnv } from "./config-loader.js";
import { createServer } from "./index.js";

let config: ReturnType<typeof loadConfigFromEnv>;
try {
  config = loadConfigFromEnv();
} catch (err) {
  console.error(`Error: ${err instanceof Error ? err.message : String(err)}`);
  process.exit(1);
}

const server = createServer(config);

// Graceful shutdown
function shutdown() {
  console.log("\nShutting down Symphony server...");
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
    console.log(`Symphony server started on port ${config.port ?? 3000}`);
    console.log(`  Agent Runner: ${config.agentRunner ?? "mock"}`);
    console.log(
      `  Triage LLM: ${config.triage?.openaiApiKey ? "OpenAI" : "rule-based"}`,
    );
    console.log(`  Inbox: ${config.inboxPath}`);
    console.log(`  Tasks: ${config.tasksDir}`);
    console.log(`  Workflow: ${config.workflowPath}`);
  })
  .catch((err) => {
    console.error("Failed to start Symphony server:", err);
    process.exit(1);
  });
