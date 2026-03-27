import type {
  AgentEvent,
  AgentRunner,
  AgentSession,
  AgentStatus,
  TaskMarkdown,
  TokenUsage,
} from "@symphony/shared";
import {
  spawnCliProcess,
  type CliProcess,
  type SpawnFn,
} from "./cli-process.js";

// TODO: Extract base SessionState interface to @symphony/shared to reduce duplication with codex-runner.ts
/**
 * Internal session state tracked by ClaudeCodeRunner.
 */
interface SessionState {
  session: AgentSession;
  status: AgentStatus;
  tokenUsage: TokenUsage;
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
}

/**
 * AgentRunner implementation that wraps the Claude Code CLI.
 *
 * Spawns `claude --print --output-format stream-json -p "<prompt>"`
 * as a subprocess and streams its output as AgentEvent items.
 */
export class ClaudeCodeRunner implements AgentRunner {
  // TODO: Implement session cleanup to prevent memory leak in long-running servers
  private sessions: Map<string, SessionState> = new Map();
  private readonly cliPath: string;
  private readonly timeoutMs: number | undefined;
  private readonly env: Record<string, string>;
  private readonly spawnFn: SpawnFn | undefined;

  constructor(options: ClaudeCodeRunnerOptions = {}) {
    this.cliPath = options.cliPath ?? "claude";
    this.timeoutMs = options.timeoutMs;
    this.env = options.env ?? {};
    this.spawnFn = options.spawnFn;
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
              const parsed: unknown = JSON.parse(trimmed);
              if (
                typeof parsed === "object" &&
                parsed !== null
              ) {
                const obj = parsed as Record<string, unknown>;

                // Extract token usage if present
                if (
                  typeof obj.usage === "object" &&
                  obj.usage !== null
                ) {
                  const usage = obj.usage as Record<string, unknown>;
                  const inputTokens =
                    typeof usage.input_tokens === "number"
                      ? usage.input_tokens
                      : 0;
                  const outputTokens =
                    typeof usage.output_tokens === "number"
                      ? usage.output_tokens
                      : 0;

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
                const content =
                  typeof obj.content === "string"
                    ? obj.content
                    : typeof obj.result === "string"
                      ? obj.result
                      : trimmed;

                yield {
                  type: "log",
                  timestamp: now(),
                  payload: { message: content },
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
        yield {
          type: "status-change",
          timestamp: now(),
          payload: { status: "completed" },
        };
      } else {
        state.status = "failed";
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
