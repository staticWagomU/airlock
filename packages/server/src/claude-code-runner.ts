import type {
  AgentEvent,
  AgentRunner,
  AgentSession,
  AgentStatus,
  BaseSessionState,
  TaskMarkdown,
  TokenUsage,
} from "@symphony/shared";
import {
  spawnCliProcess,
  type CliProcess,
  type SpawnFn,
} from "./cli-process.js";
import { claudeStreamEventSchema } from "./schemas/claude-cli-stream.js";

/**
 * Internal session state tracked by ClaudeCodeRunner.
 * Extends BaseSessionState with CLI-specific fields.
 */
interface ClaudeSessionState extends BaseSessionState {
  process: CliProcess | null;
}

/**
 * Configuration options for ClaudeCodeRunner.
 */
export interface ClaudeCodeRunnerOptions {
  /** Path to the claude CLI binary (default: "claude") */
  cliPath?: string;
  /** Timeout in milliseconds for CLI execution (default: none) */
  timeoutMs?: number;
  /** Additional environment variables for the CLI process */
  env?: Record<string, string>;
  /** Injected spawn function for testing (default: child_process.spawn) */
  spawnFn?: SpawnFn;
  /** GC sweep interval in ms (default: 60000) */
  gcIntervalMs?: number;
  /** TTL for completed sessions before GC removal in ms (default: 300000) */
  gcTtlMs?: number;
}

/**
 * AgentRunner implementation that wraps the Claude Code CLI.
 *
 * Spawns `claude --print --output-format stream-json -p "<prompt>"`
 * as a subprocess and streams its output as AgentEvent items.
 */
export class ClaudeCodeRunner implements AgentRunner {
  private sessions: Map<string, ClaudeSessionState> = new Map();
  private gcTimer: ReturnType<typeof setInterval> | null = null;
  private readonly cliPath: string;
  private readonly timeoutMs: number | undefined;
  private readonly env: Record<string, string>;
  private readonly spawnFn: SpawnFn | undefined;

  constructor(options: ClaudeCodeRunnerOptions = {}) {
    this.cliPath = options.cliPath ?? "claude";
    this.timeoutMs = options.timeoutMs;
    this.env = options.env ?? {};
    this.spawnFn = options.spawnFn;

    const gcIntervalMs = options.gcIntervalMs ?? 60_000;
    const gcTtlMs = options.gcTtlMs ?? 300_000;
    this.gcTimer = setInterval(() => {
      const now = Date.now();
      for (const [id, state] of this.sessions) {
        if (state.completedAt && now - state.completedAt > gcTtlMs) {
          this.sessions.delete(id);
        }
      }
    }, gcIntervalMs);
  }

  async initialize(
    workspace: string,
    task: TaskMarkdown,
  ): Promise<AgentSession> {
    const sessionId = crypto.randomUUID().slice(0, 8);
    const session: AgentSession = {
      sessionId,
      threadId: crypto.randomUUID().slice(0, 8),
      turnId: crypto.randomUUID().slice(0, 8),
      workspacePath: workspace,
      taskId: task.id,
    };

    this.sessions.set(sessionId, {
      session,
      status: "running",
      tokenUsage: { input: 0, output: 0, total: 0 },
      process: null,
    });

    return session;
  }

  async *run(
    session: AgentSession,
    prompt: string,
  ): AsyncIterableIterator<AgentEvent> {
    const state = this.sessions.get(session.sessionId);
    if (!state) {
      throw new Error(
        `Session not found: ${session.sessionId}. Call initialize() first.`,
      );
    }

    const now = () => new Date().toISOString();

    // Build the prompt: use the provided prompt, or fall back to the task description
    const effectivePrompt = prompt || `Execute task ${session.taskId}`;

    // Spawn the claude CLI process
    const args = [
      "--print",
      "--output-format",
      "stream-json",
      "-p",
      effectivePrompt,
    ];

    const cliProcess = spawnCliProcess(
      {
        command: this.cliPath,
        args,
        cwd: session.workspacePath,
        env: this.env,
        timeoutMs: this.timeoutMs,
      },
      this.spawnFn,
    );

    state.process = cliProcess;

    yield {
      type: "log",
      timestamp: now(),
      payload: {
        message: `[claude-code] Starting CLI: ${this.cliPath} ${args.join(" ")}`,
      },
    };

    // Accumulate partial JSON lines for stream-json parsing
    let lineBuffer = "";

    try {
      for await (const outputEvent of cliProcess.output()) {
        if (outputEvent.stream === "stdout") {
          // Claude --output-format stream-json emits one JSON object per line
          lineBuffer += outputEvent.data;
          const lines = lineBuffer.split("\n");
          // Keep the last (possibly incomplete) line in the buffer
          lineBuffer = lines.pop() ?? "";

          for (const line of lines) {
            const trimmed = line.trim();
            if (!trimmed) continue;

            try {
              const raw: unknown = JSON.parse(trimmed);
              const parseResult = claudeStreamEventSchema.safeParse(raw);

              if (parseResult.success) {
                const obj = parseResult.data;

                // Extract token usage if present
                if (obj.usage) {
                  const inputTokens = obj.usage.input_tokens;
                  const outputTokens = obj.usage.output_tokens;

                  state.tokenUsage.input += inputTokens;
                  state.tokenUsage.output += outputTokens;
                  state.tokenUsage.total += inputTokens + outputTokens;

                  yield {
                    type: "token-usage",
                    timestamp: now(),
                    payload: {
                      input: inputTokens,
                      output: outputTokens,
                      total: inputTokens + outputTokens,
                    },
                  };
                }

                // Yield log event for content
                const content = obj.content ?? obj.result ?? trimmed;

                yield {
                  type: "log",
                  timestamp: now(),
                  payload: { message: content },
                };
              } else {
                // Valid JSON but unexpected shape — log as-is
                yield {
                  type: "log",
                  timestamp: now(),
                  payload: { message: trimmed },
                };
              }
            } catch {
              // Not valid JSON — treat as raw log output
              yield {
                type: "log",
                timestamp: now(),
                payload: { message: trimmed },
              };
            }
          }
        } else {
          // stderr output → log as warning
          yield {
            type: "log",
            timestamp: now(),
            payload: {
              message: `[claude-code:stderr] ${outputEvent.data.trimEnd()}`,
            },
          };
        }
      }

      // Process any remaining buffered content
      if (lineBuffer.trim()) {
        yield {
          type: "log",
          timestamp: now(),
          payload: { message: lineBuffer.trim() },
        };
      }

      // Wait for exit and determine final status
      const exitResult = await cliProcess.waitForExit();

      if (exitResult.code === 0) {
        state.status = "completed";
        state.completedAt = Date.now();
        yield {
          type: "status-change",
          timestamp: now(),
          payload: { status: "completed" },
        };
      } else {
        state.status = "failed";
        state.completedAt = Date.now();
        yield {
          type: "status-change",
          timestamp: now(),
          payload: {
            status: "failed",
            exitCode: exitResult.code,
            signal: exitResult.signal,
          },
        };
      }
    } catch (err: unknown) {
      state.status = "failed";
      state.completedAt = Date.now();
      const message =
        err instanceof Error ? err.message : String(err);

      yield {
        type: "error",
        timestamp: now(),
        payload: { message: `[claude-code] Error: ${message}` },
      };

      yield {
        type: "status-change",
        timestamp: now(),
        payload: { status: "failed" },
      };
    } finally {
      state.process = null;
    }
  }

  async cancel(session: AgentSession): Promise<void> {
    const state = this.sessions.get(session.sessionId);
    if (!state) {
      throw new Error(
        `Session not found: ${session.sessionId}. Cannot cancel.`,
      );
    }
    if (state.status === "completed") {
      throw new Error(
        `Session ${session.sessionId} is already completed. Cannot cancel.`,
      );
    }

    // Kill the CLI process if it's still running
    if (state.process?.running) {
      state.process.kill();
    }

    state.status = "failed";
    state.completedAt = Date.now();
  }

  cleanup(session: AgentSession): void {
    this.sessions.delete(session.sessionId);
  }

  dispose(): void {
    if (this.gcTimer) {
      clearInterval(this.gcTimer);
      this.gcTimer = null;
    }
  }

  async getStatus(session: AgentSession): Promise<AgentStatus> {
    const state = this.sessions.get(session.sessionId);
    if (!state) {
      return "failed";
    }
    return state.status;
  }

  async getTokenUsage(session: AgentSession): Promise<TokenUsage> {
    const state = this.sessions.get(session.sessionId);
    if (!state) {
      return { input: 0, output: 0, total: 0 };
    }
    return { ...state.tokenUsage };
  }
}
