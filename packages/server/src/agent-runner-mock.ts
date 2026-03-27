import type {
  AgentEvent,
  AgentRunner,
  AgentSession,
  AgentStatus,
  TaskMarkdown,
  TokenUsage,
} from "@symphony/shared";

// TODO: Implement ClaudeCodeRunner and CodexRunner

interface SessionState {
  session: AgentSession;
  status: AgentStatus;
}

/**
 * Mock implementation of AgentRunner for development and testing.
 */
export class MockAgentRunner implements AgentRunner {
  private sessions: Map<string, SessionState> = new Map();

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

    this.sessions.set(sessionId, { session, status: "running" });
    return session;
  }

  async *run(
    session: AgentSession,
    _prompt: string,
  ): AsyncIterableIterator<AgentEvent> {
    const state = this.sessions.get(session.sessionId);
    if (!state) {
      throw new Error(
        `Session not found: ${session.sessionId}. Call initialize() first.`,
      );
    }

    const now = () => new Date().toISOString();

    // Yield a log event
    yield {
      type: "log",
      timestamp: now(),
      payload: { message: `[mock] Starting task ${session.taskId}` },
    };

    // Simulate 100ms processing delay
    await new Promise((resolve) => setTimeout(resolve, 100));

    // Yield a completion event
    yield {
      type: "status-change",
      timestamp: now(),
      payload: { status: "completed" },
    };

    const runState = this.sessions.get(session.sessionId);
    if (runState) {
      runState.status = "completed";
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
    state.status = "failed";
  }

  async getStatus(session: AgentSession): Promise<AgentStatus> {
    const state = this.sessions.get(session.sessionId);
    if (!state) {
      return "failed";
    }
    return state.status;
  }

  async getTokenUsage(_session: AgentSession): Promise<TokenUsage> {
    return { input: 100, output: 50, total: 150 };
  }
}
