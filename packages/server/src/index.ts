// @airlock/server - Orchestrator, AmbientMonitor, TriageEngine, AgentRunner

import { createServer as createNodeServer } from "node:http";
import type {
  ExecutionArtifacts,
  ExecutionProfile,
  LLMProviderConfig,
  ServerEvent,
} from "@airlock/shared";
import { getRequestListener } from "@hono/node-server";
import {
  type AgentRunnerType,
  createAgentRunner,
} from "./agent-runner-factory.js";
import { AmbientCrewRegistry } from "./ambient-crew.js";
import { saveTaskWithInitialMemory } from "./ambient-memory-service.js";
import { AmbientMonitor } from "./ambient-monitor.js";
import { AmbientRouter } from "./ambient-router.js";
import { createApp } from "./api.js";
import { InMemoryAuditLogStore } from "./audit-log-store.js";
import {
  buildCredentialsFromEnv,
  CompositeConnectorSource,
  FileReadOnlyConnectorSource,
  GmailConnectorSource,
  GoogleCalendarConnectorSource,
  LineWorksConnectorSource,
  MockConnectorRegistry,
  MockReadOnlyConnectorSource,
  SlackConnectorSource,
} from "./connectors/index.js";
import { InMemoryExecutorQueue } from "./executor-queue.js";
import { LeaseManager } from "./lease-manager.js";
import { buildDefaultCredentialResolver } from "./llm-auth/index.js";
import { OpenAITriageClient } from "./llm-triage-client.js";
import type { ProviderUsageFetcher } from "./llm-usage/index.js";
import {
  AnthropicUsageFetcher,
  OpenAICodexUsageFetcher,
  UsageMonitor,
} from "./llm-usage/index.js";
import { Orchestrator } from "./orchestrator.js";
import { maybeRecordExecutorResultForTaskEvent } from "./packet-result-bridge.js";
import {
  defaultPartitionedAmbientStoreDir,
  PartitionedAmbientStore,
} from "./partitioned-ambient-store.js";
import {
  defaultPartitionedConnectorConfigStoreDir,
  PartitionedConnectorConfigStore,
} from "./partitioned-connector-config-store.js";
import { SqliteAmbientStore } from "./sqlite-ambient-store.js";
import { SqliteConnectorConfigStore } from "./sqlite-connector-config-store.js";
import { TaskMarkdownManager } from "./task-markdown-manager.js";
import { TriageEngine } from "./triage-engine.js";
import { WorkerMessageHandler } from "./worker-message-handler.js";
import { WorkerRegistry } from "./worker-registry.js";
import { loadWorkflow } from "./workflow-loader.js";
import { WorkflowWatcher } from "./workflow-watcher.js";
import { WorkspaceManager } from "./workspace-manager.js";
import { WsServer } from "./ws-server.js";

export {
  AGENT_RUNNER_TYPES,
  type AgentRunnerConfig,
  type AgentRunnerFactoryDeps,
  type AgentRunnerType,
  createAgentRunner as createAgentRunnerFromConfig,
  createAgentRunnerFromProfile,
  createAgentRunnerWithDeps,
} from "./agent-runner-factory.js";
export { MockAgentRunner } from "./agent-runner-mock.js";
export { type AmbientLink, buildAmbientLinks } from "./ambient-links.js";
export { AmbientMonitor } from "./ambient-monitor.js";
export { AmbientRouter } from "./ambient-router.js";
export type { AmbientStore } from "./ambient-store.js";
export { InMemoryAmbientStore } from "./ambient-store.js";
export type { ApiDeps } from "./api.js";
export { createApp } from "./api.js";
// Re-export all modules
export type { AuditLogStore } from "./audit-log-store.js";
export { InMemoryAuditLogStore } from "./audit-log-store.js";
export {
  AUTO_CONTINUATION_FORBIDDEN_CATEGORIES,
  type AutoContinuationDecision,
  type AutoContinuationForbiddenCategory,
  evaluateAutoContinuationPolicy,
} from "./auto-continuation-policy.js";
export { BaseAgentRunner } from "./base-agent-runner.js";
export type { RunnableAgentTool } from "./built-in-tools.js";
export { createMemoryTools, createSubAgentTools } from "./built-in-tools.js";
export type { ClaudeCodeRunnerOptions } from "./claude-code-runner.js";
export { ClaudeCodeRunner } from "./claude-code-runner.js";
export type {
  CliExitResult,
  CliOutputEvent,
  CliProcess,
  CliProcessOptions,
  SpawnFn,
} from "./cli-process.js";
export { spawnCliProcess } from "./cli-process.js";
export type { CodexCliRunnerOptions } from "./codex-cli-runner.js";
export { CodexCliRunner } from "./codex-cli-runner.js";
export type { OpenAIClient, OpenAIStreamEvent } from "./codex-runner.js";
export { CodexRunner, MockOpenAIClient } from "./codex-runner.js";
export type { CliOverrides } from "./config-loader.js";
export { loadConfig, loadConfigFromEnv } from "./config-loader.js";
export { validateConfig } from "./config-validator.js";
export {
  CapabilityAwareConnectorSource,
  // Types
  type ConnectorAccessProfile,
  type ConnectorCapability,
  type ConnectorOperation,
  ConnectorOperationError,
  type ConnectorRegistry,
  createReadOnlyConnector,
  DEFAULT_READ_ONLY_CONNECTOR_CAPABILITIES,
  FileReadOnlyConnectorSource,
  // Implementations
  inferBoundaryHintFromAccountId,
  MockConnectorRegistry,
  MockReadOnlyConnectorSource,
  READ_ONLY_CONNECTOR_KINDS,
  type ReadOnlyConnector,
  type ReadOnlyConnectorKind,
  type ReadOnlyConnectorRecord,
  type ReadOnlyConnectorSource,
  supportsOperation,
  validateConnectorCapabilities,
} from "./connectors/index.js";
export { ContextCompressor } from "./context-compressor.js";
export type { DispatchTarget } from "./dispatch-strategy.js";
export { resolveDispatchTarget } from "./dispatch-strategy.js";
export {
  mapErrorToPhase,
  ReadTimeoutError,
  ReconciliationCancelError,
  StallError,
  TurnTimeoutError,
  UserInputRequiredError,
} from "./errors.js";
export {
  ExeDevExecutor,
  type ExeDevExecutorConfig,
  type ExeDevExecutorOptions,
  type ExeDevUsageSnapshot,
  toExeDevSshHostConfig,
} from "./exe-dev-executor.js";
export type { ExecCommand } from "./execution-artifacts.js";
export {
  collectArtifactsFromWorkspace,
  parseFollowUpsFromOutput,
  parseVerificationResultsFromOutput,
} from "./execution-artifacts.js";
export {
  intersectAllowedTools,
  narrowPermissionsWithProfile,
  resolveExecutionProfile,
} from "./execution-profile-resolver.js";
export {
  type ExecutorDispatchRequest,
  type ExecutorDispatchResult,
  ExecutorDispatchService,
  type ExecutorDispatchServiceOptions,
} from "./executor-dispatch-service.js";
export type { ExecutorQueue } from "./executor-queue.js";
export { InMemoryExecutorQueue } from "./executor-queue.js";
export {
  type ExecutorRegistration,
  ExecutorRegistry,
  type ExecutorResolveRequest,
  type ExecutorResolveResult,
} from "./executor-registry.js";
export {
  type BuildExecutorStartRequestOptions,
  buildExecutorStartRequestFromTaskPacket,
} from "./executor-start-request-mapper.js";
export {
  applyHarnessDispatchPolicy,
  assertHarnessAutoMergeAllowed,
  evaluateHarnessPolicy,
  type HarnessPolicyDecision,
} from "./harness-policy.js";
export {
  markLineAsProcessed,
  markObsidianInboxNoteProcessed,
  type ObsidianInboxNote,
  type ObsidianInboxNoteHints,
  type ObsidianInboxNoteParseResult,
  parseInbox,
  parseObsidianInboxNote,
  readObsidianInboxNotes,
} from "./inbox-parser.js";
export { LeaseManager } from "./lease-manager.js";
export type { LLMCredential, LLMCredentialStore } from "./llm-auth/index.js";
export {
  buildDefaultCredentialResolver,
  CredentialResolver,
  EnvCredentialResolver,
} from "./llm-auth/index.js";
export type {
  LLMTriageClient,
  LLMTriageContext,
  LLMTriageResponse,
} from "./llm-triage-client.js";
export {
  MockLLMTriageClient,
  OpenAITriageClient,
} from "./llm-triage-client.js";
export {
  AnthropicUsageFetcher,
  OpenAICodexUsageFetcher,
  type ProviderUsageFetcher,
  UsageMonitor,
} from "./llm-usage/index.js";
export type { MCPConnection, MCPTransport } from "./mcp-manager.js";
export { MCPManager, MockMCPTransport } from "./mcp-manager.js";
export {
  ObsidianProgressSink,
  type ObsidianProgressSinkOptions,
  type ObsidianRunContext,
  type ResolveObsidianRunContext,
} from "./obsidian/obsidian-progress-sink.js";
export {
  ObsidianInboxMonitor,
  type ObsidianInboxMonitorOptions,
} from "./obsidian-inbox-monitor.js";
export { RealOpenAIClient } from "./openai-client.js";
export type { OrchestratorDeps } from "./orchestrator.js";
export { Orchestrator } from "./orchestrator.js";
export {
  extractPacketIdFromSourceLine,
  maybeRecordExecutorResultForTaskEvent,
} from "./packet-result-bridge.js";
export {
  defaultPartitionedAmbientStoreDir,
  PartitionedAmbientStore,
} from "./partitioned-ambient-store.js";
export {
  defaultPartitionedConnectorConfigStoreDir,
  PartitionedConnectorConfigStore,
} from "./partitioned-connector-config-store.js";
export { ProgressEventStoreSink } from "./progress-event-store-sink.js";
export {
  type ProgressProjectionRebuildOptions,
  rebuildActiveRunProjections,
} from "./progress-projection-rebuilder.js";
export { buildTaskUserContentBlock, PromptBuilder } from "./prompt-builder.js";
export type { ReconciliationDeps } from "./reconciliation-engine.js";
export { ReconciliationEngine } from "./reconciliation-engine.js";
export {
  composeResumePrompt,
  type ResumeAttemptSummary,
  type ResumePromptInput,
} from "./resume-prompt-composer.js";
export type { RetryManagerDeps } from "./retry-manager.js";
export { RetryManager } from "./retry-manager.js";
export {
  applyThreeStrikeBlockedPolicy,
  failureSignatureForRun,
  type ThreeStrikePolicyOptions,
  type ThreeStrikePolicyResult,
} from "./run-recovery-policy.js";
export {
  detectAndMarkStalledRuns,
  type RunActivitySnapshot,
  type RunStallDetectionOptions,
  type RunStallDetectionResult,
} from "./run-stall-detector.js";
export {
  formatSpritesExecutorHandle,
  isMacDependentText,
  type SpritesClientPort,
  SpritesExecutor,
  type SpritesExecutorConfig,
  type SpritesExecutorOptions,
  type SpritesSession,
  type SpritesStartSessionRequest,
  type SpritesStreamEvent,
  type SpritesUsageSnapshot,
} from "./sprites-executor.js";
export {
  defaultAmbientStorePath,
  SqliteAmbientStore,
} from "./sqlite-ambient-store.js";
export type { ConnectorConfigStore } from "./sqlite-connector-config-store.js";
export {
  defaultConnectorConfigStoreDir,
  defaultConnectorConfigStorePath,
  SqliteConnectorConfigStore,
} from "./sqlite-connector-config-store.js";
export { SqliteMemoryStore } from "./sqlite-memory-store.js";
export {
  defaultProgressEventStorePath,
  SqliteProgressEventStore,
} from "./sqlite-progress-event-store.js";
export { defaultRunStorePath, SqliteRunStore } from "./sqlite-run-store.js";
export {
  buildSshCommandInvocation,
  quotePosixShellArg,
  renderRemoteCommand,
  type SshCommandInvocation,
  type SshCommandRequest,
  type SshCommandResult,
  SshCommandRunner,
  type SshCommandRunnerOptions,
  type SshKnownHostsPolicy,
} from "./ssh-command-runner.js";
export {
  formatSshPcExecutorHandle,
  SshPcExecutor,
  type SshPcExecutorOptions,
} from "./ssh-pc-executor.js";
export {
  type RemoteWorkspaceCommandRunner,
  type RemoteWorkspacePrepareRequest,
  type RemoteWorkspacePrepareResult,
  SshRemoteWorkspaceManager,
  validateBranchName,
  validateRunId,
} from "./ssh-remote-workspace-manager.js";
export type {
  AgentExecutor,
  SubAgentManagerConfig,
} from "./sub-agent-manager.js";
export { SubAgentManager } from "./sub-agent-manager.js";
export { InMemoryTaskLock } from "./task-lock.js";
export { TaskMarkdownManager } from "./task-markdown-manager.js";
export { validateTaskPacketAgainstProfile } from "./task-packet-runtime-policy.js";
export {
  fetchCandidates,
  hasAvailableSlot,
  isBlockedByNonTerminal,
  sortForDispatch,
} from "./task-selector.js";
export { TriageEngine } from "./triage-engine.js";
export type { WorkerClientConfig } from "./worker-client.js";
export { WorkerClient } from "./worker-client.js";
export type { WorkerMessageHandlerCallbacks } from "./worker-message-handler.js";
export { WorkerMessageHandler } from "./worker-message-handler.js";
export { WorkerRegistry } from "./worker-registry.js";
export type { WorkerTaskExecutorConfig } from "./worker-task-executor.js";
export { WorkerTaskExecutor } from "./worker-task-executor.js";
export {
  loadWorkflow,
  renderPrompt,
  splitFrontMatter,
} from "./workflow-loader.js";
export type {
  WorkflowErrorCallback,
  WorkflowReloadCallback,
} from "./workflow-watcher.js";
export { WorkflowWatcher } from "./workflow-watcher.js";
export { WorkspaceManager } from "./workspace-manager.js";
export { WsServer } from "./ws-server.js";

export interface ServerConfig {
  inboxPath: string;
  tasksDir: string;
  workflowPath: string;
  ambientStorePath?: string;
  connectorConfigStorePath?: string;
  readOnlyConnectorDataDir?: string;
  host?: string;
  port?: number;

  /** Which AgentRunner implementation to use (default: "mock") */
  agentRunner?: AgentRunnerType;
  /** Configuration for ClaudeCodeRunner (when agentRunner is "claude-code") */
  claudeCode?: {
    cliPath?: string;
    env?: Record<string, string>;
  };
  /** Configuration for CodexRunner (when agentRunner is "codex") */
  codex?: {
    apiKey?: string;
    model?: string;
    baseUrl?: string;
  };
  /** Configuration for CodexCliRunner (when agentRunner is "codex-cli") */
  codexCli?: {
    cliPath?: string;
    extraArgs?: string[];
    env?: Record<string, string>;
  };

  /** Configuration for LLM-based triage */
  triage?: {
    openaiApiKey?: string;
    model?: string;
    baseUrl?: string;
  };

  /** LLM Provider configurations (from shared LLMProviderConfig) */
  providers?: LLMProviderConfig[];

  /** Execution profiles for profile-aware dispatch */
  executionProfiles?: ExecutionProfile[];
  /** Default execution profile ID when no profile is specified on a task */
  defaultExecutionProfileId?: string;

  /** Usage monitoring configuration */
  usageMonitor?: {
    enabled?: boolean;
    /** Polling interval in milliseconds (default: 300000 = 5 minutes) */
    pollIntervalMs?: number;
  };
}

export interface ServerHandle {
  start: () => Promise<void>;
  stop: () => Promise<void>;
}

/**
 * Build the TriageEngine, optionally injecting an LLM client.
 * Falls back to rule-based triage when no API key is provided.
 */
function createTriageEngine(config: ServerConfig): TriageEngine {
  if (config.triage?.openaiApiKey) {
    const llmClient = new OpenAITriageClient(
      config.triage.openaiApiKey,
      config.triage.model,
      config.triage.baseUrl,
    );
    return new TriageEngine(llmClient);
  }
  return new TriageEngine();
}

/**
 * Create and start the Airlock server.
 */
export function createServer(config: ServerConfig): ServerHandle {
  const host = config.host ?? "127.0.0.1";
  const port = config.port ?? 3000;

  let orchestrator: Orchestrator;
  let monitor: AmbientMonitor;
  let workflowWatcher: WorkflowWatcher;
  let wsServer: WsServer;
  let httpServer: ReturnType<typeof createNodeServer>;
  let usageMonitor: UsageMonitor | undefined;

  return {
    async start() {
      const workflow = await loadWorkflow(config.workflowPath);
      const ambientCrews = new AmbientCrewRegistry();
      const ambientRouter = new AmbientRouter();

      monitor = new AmbientMonitor(config.inboxPath);
      const taskManager = new TaskMarkdownManager();
      const ambientStore = config.ambientStorePath
        ? new SqliteAmbientStore(config.ambientStorePath)
        : new PartitionedAmbientStore(
            defaultPartitionedAmbientStoreDir(config.tasksDir),
          );
      const connectorConfigStore = config.connectorConfigStorePath
        ? new SqliteConnectorConfigStore(config.connectorConfigStorePath)
        : new PartitionedConnectorConfigStore(
            defaultPartitionedConnectorConfigStoreDir(config.tasksDir),
          );
      const executorQueue = new InMemoryExecutorQueue();
      const connectorRegistry = new MockConnectorRegistry();

      // Build credential store from environment variables
      const credentialStore = buildCredentialsFromEnv();

      // Base source (mock or file-based) as fallback
      const baseConnectorSource = config.readOnlyConnectorDataDir
        ? new FileReadOnlyConnectorSource(config.readOnlyConnectorDataDir)
        : new MockReadOnlyConnectorSource();

      // Composite source routes to real connectors when credentials are available
      const compositeSource = new CompositeConnectorSource({
        fallback: baseConnectorSource,
      });

      // Register real connectors
      const gmailSource = new GmailConnectorSource(credentialStore);
      const slackSource = new SlackConnectorSource(credentialStore);
      const calendarSource = new GoogleCalendarConnectorSource(credentialStore);
      const lineWorksSource = new LineWorksConnectorSource(credentialStore);

      compositeSource.register("email", gmailSource);
      compositeSource.register("slack", slackSource);
      compositeSource.register("calendar", calendarSource);
      compositeSource.register("line_works", lineWorksSource);

      const readOnlyConnectorSource = compositeSource;
      const triage = createTriageEngine(config);
      const workspaceManager = new WorkspaceManager({
        root: workflow.config.workspace.root,
        hooks: workflow.config.hooks,
      });
      const agentRunner = createAgentRunner(config);

      // Worker infrastructure
      const pendingArtifacts = new Map<string, ExecutionArtifacts>();
      const workerRegistry = new WorkerRegistry();
      const leaseManager = new LeaseManager();

      const auditLogStore = new InMemoryAuditLogStore();

      orchestrator = new Orchestrator({
        monitor,
        triage,
        taskManager,
        workspaceManager,
        agentRunner,
        config: workflow.config,
        tasksDir: config.tasksDir,
        workerRegistry,
        leaseManager,
        localHostname: process.env.AIRLOCK_HOSTNAME ?? "",
        executionProfiles: config.executionProfiles,
        defaultExecutionProfileId: config.defaultExecutionProfileId,
        agentRunnerConfig: config.executionProfiles?.length
          ? {
              agentRunner: config.agentRunner,
              claudeCode: config.claudeCode,
              codex: config.codex,
            }
          : undefined,
        auditLogStore,
      });

      monitor.onNewEntries((entries) => {
        for (const entry of entries) {
          const { task } = ambientRouter.ingestInboxEntry(entry, {
            sourceIdPrefix: "monitor",
          });
          saveTaskWithInitialMemory(
            ambientStore,
            ambientCrews.forBoundary(task.boundary).prepareTask(task),
          );
        }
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

      // Create message handler with callbacks
      const messageHandler = new WorkerMessageHandler(
        workerRegistry,
        leaseManager,
        {
          heartbeatIntervalMs:
            workflow.config.worker?.heartbeat_interval_ms ?? 30000,
          leaseTtlMs: workflow.config.worker?.lease_ttl_ms ?? 300000,
          leaseRenewalMarginMs:
            workflow.config.worker?.lease_renewal_margin_ms ?? 60000,
        },
        {
          onTaskComplete: (_taskId, _result, _message, artifacts) => {
            // Store artifacts so the bridge can use them on state transition
            if (artifacts) {
              pendingArtifacts.set(_taskId, artifacts);
            }
            // Release claim when worker reports completion
            // The orchestrator's reconcile will handle state transition
          },
          onTaskFailed: (_taskId, _error, _phase) => {
            // Release claim when worker reports failure
          },
        },
      );

      // Create WsServer WITH worker support
      wsServer = new WsServer({
        workerRegistry,
        leaseManager,
        messageHandler,
        workerConfig: {
          heartbeatIntervalMs:
            workflow.config.worker?.heartbeat_interval_ms ?? 30000,
          leaseTtlMs: workflow.config.worker?.lease_ttl_ms ?? 300000,
          leaseRenewalMarginMs:
            workflow.config.worker?.lease_renewal_margin_ms ?? 60000,
        },
      });

      // Wire wsServer back to orchestrator (circular dep resolution)
      orchestrator.setWsServer(wsServer);

      // --- Usage Monitor ---
      const credentialResolver = buildDefaultCredentialResolver();
      const usageFetchers: ProviderUsageFetcher[] = [];

      // OpenAI Codex (ChatGPT Subscription) usage
      const codexCred = credentialResolver.resolve("openai-codex");
      if (codexCred?.oauthToken) {
        usageFetchers.push(
          new OpenAICodexUsageFetcher(
            codexCred.oauthToken,
            codexCred.accountId,
          ),
        );
      }

      // Anthropic usage
      const anthropicCred = credentialResolver.resolve("anthropic");
      if (anthropicCred?.oauthToken) {
        usageFetchers.push(new AnthropicUsageFetcher(anthropicCred.oauthToken));
      }

      if (usageFetchers.length > 0 && config.usageMonitor?.enabled !== false) {
        const pollInterval = config.usageMonitor?.pollIntervalMs ?? 300_000;
        usageMonitor = new UsageMonitor(usageFetchers, pollInterval);

        usageMonitor.onUpdate((summary) => {
          wsServer.broadcast({
            type: "usage-summary" as const,
            payload: summary,
          });
        });
      }

      // Pipe orchestrator events to WebSocket
      orchestrator.on("event", (event: ServerEvent) => {
        wsServer.broadcast(event);

        if (event.type === "task-status-update") {
          const artifacts = pendingArtifacts.get(event.taskId);
          if (artifacts) {
            pendingArtifacts.delete(event.taskId);
          }

          // Emit escalation event when artifacts contain an escalationReason
          if (artifacts?.escalationReason) {
            wsServer.broadcast({
              type: "escalation" as const,
              taskId: event.taskId,
              reason: artifacts.escalationReason,
              severity: "warning" as const,
              timestamp: new Date().toISOString(),
            });
          }

          maybeRecordExecutorResultForTaskEvent({
            event,
            executorQueue,
            taskManager,
            tasksDir: config.tasksDir,
            artifacts,
          }).catch(() => {});
        }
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
          workerCount: snap.workers?.length ?? 0,
          workers: (snap.workers ?? []).map((w) => ({
            workerId: w.workerId,
            hostname: w.hostname,
            status: w.status,
            runningCount: leaseManager.getByWorker(w.workerId).length,
            lastHeartbeatAt: w.lastHeartbeatAt,
          })),
        };
      });

      const app = createApp({
        orchestrator,
        taskManager,
        tasksDir: config.tasksDir,
        ambientStore,
        executorQueue,
        connectorRegistry,
        connectorConfigStore,
        readOnlyConnectorSource,
        agentRunnerType: config.agentRunner ?? "mock",
        workerRegistry,
        leaseManager,
      });

      httpServer = createNodeServer(getRequestListener(app.fetch));

      // Handle WebSocket upgrades
      httpServer.on("upgrade", (request, socket, head) => {
        wsServer.handleUpgrade(request, socket, head);
      });

      await new Promise<void>((resolve) => {
        httpServer.listen(port, host, () => {
          resolve();
        });
      });

      monitor.start();
      workflowWatcher.start();
      orchestrator.start();
      usageMonitor?.start();
    },

    async stop() {
      usageMonitor?.stop();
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
