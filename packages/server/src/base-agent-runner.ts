import type {
  AgentEvent,
  AgentRunner,
  AgentRunnerInitOptions,
  AgentSession,
  AgentStatus,
  BaseSessionState,
  TaskMarkdown,
  TokenUsage,
} from "@symphony/shared";
import { ReadTimeoutError } from "./errors.js";

/**
 * Abstract base class for AgentRunner implementations.
 *
 * Provides common session management (Map, GC, CRUD) so that concrete
 * subclasses only need to implement run() and optionally doCancel().
 *
 * @typeParam S - Session state type (must extend BaseSessionState)
 */
export abstract class BaseAgentRunner<
  S extends BaseSessionState = BaseSessionState,
> implements AgentRunner
{
  protected sessions: Map<string, S> = new Map();
  private gcTimer: ReturnType<typeof setInterval> | null = null;

  constructor(options?: { gcIntervalMs?: number; gcTtlMs?: number }) {
    const gcIntervalMs = options?.gcIntervalMs ?? 60_000;
    const gcTtlMs = options?.gcTtlMs ?? 300_000;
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
    options?: AgentRunnerInitOptions,
  ): Promise<AgentSession> {
    const sessionId = crypto.randomUUID().slice(0, 8);
    const session: AgentSession = {
      sessionId,
      threadId: crypto.randomUUID().slice(0, 8),
      turnId: crypto.randomUUID().slice(0, 8),
      workspacePath: workspace,
      taskId: task.id,
    };

    this.sessions.set(sessionId, this.createInitialState(session));

    // SPEC §10.6: read timeout for session initialization
    if (options?.readTimeoutMs != null && options.readTimeoutMs > 0) {
      const timeout = new Promise<never>((_, reject) => {
        setTimeout(() => reject(new ReadTimeoutError()), options.readTimeoutMs);
      });
      await Promise.race([Promise.resolve(), timeout]);
    }

    return session;
  }

  abstract run(
    session: AgentSession,
    prompt: string,
  ): AsyncIterableIterator<AgentEvent>;

  async cancel(session: AgentSession): Promise<void> {
    const state = this.getSessionOrThrow(session.sessionId, "Cannot cancel");
    if (state.status === "completed") {
      throw new Error(
        `Session ${session.sessionId} is already completed. Cannot cancel.`,
      );
    }

    await this.doCancel(state);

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
    if (!state) return "failed";
    return state.status;
  }

  async getTokenUsage(session: AgentSession): Promise<TokenUsage> {
    const state = this.sessions.get(session.sessionId);
    if (!state) return { input: 0, output: 0, total: 0 };
    return { ...state.tokenUsage };
  }

  /**
   * Create the initial session state. Subclasses override this to add
   * runner-specific fields (e.g. CliProcess, AbortController).
   */
  protected abstract createInitialState(session: AgentSession): S;

  /**
   * Hook for subclass-specific cancel logic (e.g. kill process, abort API call).
   * Called after validation but before setting status to "failed".
   * Default is a no-op.
   */
  protected async doCancel(_state: S): Promise<void> {}

  /**
   * Look up a session by ID or throw with a contextual error message.
   */
  protected getSessionOrThrow(sessionId: string, context: string): S {
    const state = this.sessions.get(sessionId);
    if (!state) {
      throw new Error(`Session not found: ${sessionId}. ${context}.`);
    }
    return state;
  }
}
