import type {
  AgentEvent,
  AgentRunnerInitOptions,
  AgentSession,
  BaseSessionState,
  TaskMarkdown,
} from "@airlock/shared";
import { BaseAgentRunner } from "./base-agent-runner.js";
import {
  type CliProcess,
  type SpawnFn,
  spawnCliProcess,
} from "./cli-process.js";

interface CodexCliSessionState extends BaseSessionState {
  process: CliProcess | null;
}

export interface CodexCliRunnerOptions {
  /** Path to the codex CLI binary (default: "codex") */
  cliPath?: string;
  /** Extra args appended after `codex exec --json` */
  extraArgs?: string[];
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
 * AgentRunner implementation that wraps the local Codex CLI.
 *
 * This runner intentionally uses the user's existing Codex CLI auth
 * (`CODEX_HOME`/`~/.codex/auth.json`) instead of requiring an OpenAI API key.
 */
export class CodexCliRunner extends BaseAgentRunner<CodexCliSessionState> {
  private readonly cliPath: string;
  private readonly extraArgs: string[];
  private readonly timeoutMs: number | undefined;
  private readonly env: Record<string, string>;
  private readonly spawnFn: SpawnFn | undefined;

  constructor(options: CodexCliRunnerOptions = {}) {
    super({
      gcIntervalMs: options.gcIntervalMs,
      gcTtlMs: options.gcTtlMs,
    });
    this.cliPath = options.cliPath ?? "codex";
    this.extraArgs = options.extraArgs ?? [];
    this.timeoutMs = options.timeoutMs;
    this.env = options.env ?? {};
    this.spawnFn = options.spawnFn;
  }

  protected createInitialState(session: AgentSession): CodexCliSessionState {
    return {
      session,
      status: "running",
      tokenUsage: { input: 0, output: 0, total: 0 },
      process: null,
    };
  }

  override async initialize(
    workspace: string,
    task: TaskMarkdown,
    options?: AgentRunnerInitOptions,
  ): Promise<AgentSession> {
    return super.initialize(workspace, task, options);
  }

  async *run(
    session: AgentSession,
    prompt: string,
  ): AsyncIterableIterator<AgentEvent> {
    const state = this.getSessionOrThrow(
      session.sessionId,
      "Call initialize() first",
    );
    const now = () => new Date().toISOString();
    const effectivePrompt = prompt || `Execute task ${session.taskId}`;
    const args = ["exec", "--json", ...this.extraArgs];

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

    cliProcess.write(`${effectivePrompt}\n`);
    cliProcess.endInput();

    yield {
      type: "log",
      timestamp: now(),
      payload: {
        message: `[codex-cli] Starting CLI: ${this.cliPath} ${args.join(" ")}`,
      },
    };

    let lineBuffer = "";

    try {
      for await (const outputEvent of cliProcess.output()) {
        if (outputEvent.stream === "stdout") {
          lineBuffer += outputEvent.data;
          const lines = lineBuffer.split("\n");
          lineBuffer = lines.pop() ?? "";

          for (const line of lines) {
            const trimmed = line.trim();
            if (!trimmed) continue;
            yield toLogEvent(trimmed, now());
          }
        } else {
          yield {
            type: "log",
            timestamp: now(),
            payload: {
              message: `[codex-cli:stderr] ${outputEvent.data.trimEnd()}`,
            },
          };
        }
      }

      if (lineBuffer.trim()) {
        yield toLogEvent(lineBuffer.trim(), now());
      }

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
      const message = err instanceof Error ? err.message : String(err);

      yield {
        type: "error",
        timestamp: now(),
        payload: { message: `[codex-cli] Error: ${message}` },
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

  protected async doCancel(state: CodexCliSessionState): Promise<void> {
    if (state.process?.running) {
      state.process.kill();
    }
  }
}

function toLogEvent(message: string, timestamp: string): AgentEvent {
  const parsed = parseJsonLogMessage(message);
  return {
    type: "log",
    timestamp,
    payload: { message: parsed },
  };
}

function parseJsonLogMessage(line: string): string {
  try {
    const value: unknown = JSON.parse(line);
    if (typeof value !== "object" || value === null) {
      return line;
    }
    const obj = value as Record<string, unknown>;
    for (const key of ["message", "text", "content", "result"]) {
      const candidate = obj[key];
      if (typeof candidate === "string" && candidate.trim()) {
        return candidate;
      }
    }
    return line;
  } catch {
    return line;
  }
}
