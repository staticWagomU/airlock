// @symphony/server - Orchestrator, AmbientMonitor, TriageEngine, AgentRunner

import { createServer as createNodeServer } from "node:http";
import type { ServerEvent } from "@symphony/shared";
import { MockAgentRunner } from "./agent-runner-mock.js";
import { AmbientMonitor } from "./ambient-monitor.js";
import { createApp } from "./api.js";
import { Orchestrator } from "./orchestrator.js";
import { TaskMarkdownManager } from "./task-markdown-manager.js";
import { TriageEngine } from "./triage-engine.js";
import { loadWorkflow } from "./workflow-loader.js";
import { WorkflowWatcher } from "./workflow-watcher.js";
import { WorkspaceManager } from "./workspace-manager.js";
import { WsServer } from "./ws-server.js";

export { MockAgentRunner } from "./agent-runner-mock.js";
export { AmbientMonitor } from "./ambient-monitor.js";
export { BaseAgentRunner } from "./base-agent-runner.js";
export type { ApiDeps } from "./api.js";
export { createApp } from "./api.js";
// Re-export all modules
export { markLineAsProcessed, parseInbox } from "./inbox-parser.js";
export type { OrchestratorDeps } from "./orchestrator.js";
export { Orchestrator } from "./orchestrator.js";
export { TaskMarkdownManager } from "./task-markdown-manager.js";
export { TriageEngine } from "./triage-engine.js";
export {
  loadWorkflow,
  renderPrompt,
  splitFrontMatter,
} from "./workflow-loader.js";
export { WorkflowWatcher } from "./workflow-watcher.js";
export type {
  WorkflowReloadCallback,
  WorkflowErrorCallback,
} from "./workflow-watcher.js";
export { WorkspaceManager } from "./workspace-manager.js";
export { WsServer } from "./ws-server.js";
export { ClaudeCodeRunner } from "./claude-code-runner.js";
export type { ClaudeCodeRunnerOptions } from "./claude-code-runner.js";
export { spawnCliProcess } from "./cli-process.js";
export type { CliProcess, CliProcessOptions, CliOutputEvent, CliExitResult, SpawnFn } from "./cli-process.js";
export { CodexRunner, MockOpenAIClient } from "./codex-runner.js";
export type { OpenAIClient, OpenAIStreamEvent } from "./codex-runner.js";
export { MockLLMTriageClient, OpenAITriageClient } from "./llm-triage-client.js";
export type { LLMTriageClient, LLMTriageResponse, LLMTriageContext } from "./llm-triage-client.js";
export { SqliteMemoryStore } from "./sqlite-memory-store.js";

/**
 * Create and start the Symphony server.
 */
export function createServer(config: {
  inboxPath: string;
  tasksDir: string;
  workflowPath: string;
  port?: number;
}): { start: () => Promise<void>; stop: () => Promise<void> } {
  const port = config.port ?? 3000;

  let orchestrator: Orchestrator;
  let monitor: AmbientMonitor;
  let workflowWatcher: WorkflowWatcher;
  let wsServer: WsServer;
  let httpServer: ReturnType<typeof createNodeServer>;

  return {
    async start() {
      const workflow = await loadWorkflow(config.workflowPath);

      monitor = new AmbientMonitor(config.inboxPath);
      const taskManager = new TaskMarkdownManager();
      const triage = new TriageEngine();
      const workspaceManager = new WorkspaceManager({
        root: workflow.config.workspace.root,
        hooks: workflow.config.hooks,
      });
      const agentRunner = new MockAgentRunner();

      orchestrator = new Orchestrator({
        monitor,
        triage,
        taskManager,
        workspaceManager,
        agentRunner,
        config: workflow.config,
        tasksDir: config.tasksDir,
      });

      // Create WorkflowWatcher for dynamic reload
      workflowWatcher = new WorkflowWatcher(config.workflowPath);
      workflowWatcher.setInitialWorkflow(workflow);
      workflowWatcher.onReload((newWorkflow) => {
        orchestrator.updateConfig(newWorkflow.config);
        workspaceManager.updateConfig({
          root: newWorkflow.config.workspace.root,
          hooks: newWorkflow.config.hooks,
        });
      });
      workflowWatcher.onError((error) => {
        console.error(
          "WORKFLOW.md reload failed (keeping previous config):",
          error.message,
        );
      });

      wsServer = new WsServer();

      // Pipe orchestrator events to WebSocket
      orchestrator.on("event", (event: ServerEvent) => {
        wsServer.broadcast(event);
      });

      // Start heartbeat
      wsServer.startHeartbeat(() => {
        const snap = orchestrator.getSnapshot();
        const now = Date.now();
        return {
          runningCount: Object.keys(snap.running).length,
          pendingTriageCount: snap.pendingTriage.length,
          awaitingDecisionCount: snap.awaitingDecision.length,
          retryQueueCount: Object.keys(snap.retryAttempts).length,
          tokenTotals: snap.tokenTotals,
          runningSessions: Object.entries(snap.running).map(
            ([taskId, entry]) => ({
              taskId,
              sessionId: entry.session.sessionId,
              status: "running" as const,
              elapsedMs: now - new Date(entry.startedAt).getTime(),
            }),
          ),
        };
      });

      const app = createApp({
        orchestrator,
        taskManager,
        tasksDir: config.tasksDir,
      });

      httpServer = createNodeServer(app.fetch as never);

      // Handle WebSocket upgrades
      httpServer.on("upgrade", (request, socket, head) => {
        wsServer.handleUpgrade(request, socket, head);
      });

      await new Promise<void>((resolve) => {
        httpServer.listen(port, () => {
          resolve();
        });
      });

      monitor.start();
      workflowWatcher.start();
      orchestrator.start();
    },

    async stop() {
      orchestrator?.stop();
      await workflowWatcher?.stop();
      await monitor?.stop();
      wsServer?.close();
      await new Promise<void>((resolve) => {
        if (httpServer) {
          httpServer.close(() => resolve());
        } else {
          resolve();
        }
      });
    },
  };
}
