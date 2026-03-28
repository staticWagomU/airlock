import type {
  AgentEvent,
  AgentSession,
  BaseSessionState,
  TokenUsage,
} from "@symphony/shared";
import { BaseAgentRunner } from "./base-agent-runner.js";

/**
 * Mock implementation of AgentRunner for development and testing.
 */
export class MockAgentRunner extends BaseAgentRunner<BaseSessionState> {
  constructor(options?: { gcIntervalMs?: number; gcTtlMs?: number }) {
    super(options);
  }

  protected createInitialState(session: AgentSession): BaseSessionState {
    return {
      session,
      status: "running",
      tokenUsage: { input: 0, output: 0, total: 0 },
    };
  }

  async *run(
    session: AgentSession,
    _prompt: string,
  ): AsyncIterableIterator<AgentEvent> {
    const state = this.getSessionOrThrow(
      session.sessionId,
      "Call initialize() first",
    );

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
      runState.completedAt = Date.now();
    }
  }

  async getTokenUsage(_session: AgentSession): Promise<TokenUsage> {
    return { input: 100, output: 50, total: 150 };
  }
}
