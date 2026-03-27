import type {
  AgentEvent,
  AgentRunner,
  AgentSession,
  AgentStatus,
  TaskMarkdown,
  TokenUsage,
} from "@symphony/shared";

/**
 * A streaming event from the OpenAI Responses API.
 */
export interface OpenAIStreamEvent {
  type:
    | "response.output_text.delta"
    | "response.output_text.done"
    | "response.completed"
    | "response.failed";
  data: unknown;
}

/**
 * Abstraction over the OpenAI API client (for dependency injection / mocking).
 */
export interface OpenAIClient {
  /** Create a streaming response from the model */
  createResponse(params: {
    model: string;
    instructions: string;
    input: string;
  }): AsyncIterableIterator<OpenAIStreamEvent>;

  /** Cancel an in-progress response */
  cancelResponse(responseId: string): Promise<void>;
}

/**
 * Mock implementation of OpenAIClient for development and testing.
 *
 * Simulates a streaming response with realistic delays and token usage.
 */
export class MockOpenAIClient implements OpenAIClient {
  async *createResponse(params: {
    model: string;
    instructions: string;
    input: string;
  }): AsyncIterableIterator<OpenAIStreamEvent> {
    // Simulate streaming text deltas
    yield {
      type: "response.output_text.delta",
      data: { delta: `Processing: ${params.input.slice(0, 50)}...` },
    };

    await new Promise((resolve) => setTimeout(resolve, 100));

    yield {
      type: "response.output_text.delta",
      data: { delta: " Analyzing codebase..." },
    };

    await new Promise((resolve) => setTimeout(resolve, 100));

    yield {
      type: "response.output_text.done",
      data: { text: "Task completed successfully" },
    };

    yield {
      type: "response.completed",
      data: {
        id: `resp_${crypto.randomUUID().slice(0, 8)}`,
        usage: {
          input_tokens: 200,
          output_tokens: 100,
          total_tokens: 300,
        },
      },
    };
  }

  async cancelResponse(_responseId: string): Promise<void> {
    // No-op for mock
  }
}

/**
 * Internal session state tracked by CodexRunner.
 */
interface SessionState {
  session: AgentSession;
  status: AgentStatus;
  tokenUsage: TokenUsage;
  responseId: string | null;
  abortController: AbortController | null;
}

/**
 * AgentRunner implementation that uses the OpenAI Responses API (Codex).
 *
 * Uses an injected OpenAIClient interface, defaulting to MockOpenAIClient
 * for development. Replace with a real client for production use.
 */
export class CodexRunner implements AgentRunner {
  // TODO: Implement session cleanup to prevent memory leak in long-running servers
  private sessions: Map<string, SessionState> = new Map();
  private readonly client: OpenAIClient;
  private readonly model: string;

  constructor(
    client: OpenAIClient = new MockOpenAIClient(),
    model = "codex-mini-latest",
  ) {
    this.client = client;
    this.model = model;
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
      responseId: null,
      abortController: null,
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
    const effectivePrompt = prompt || `Execute task ${session.taskId}`;

    state.abortController = new AbortController();

    yield {
      type: "log",
      timestamp: now(),
      payload: {
        message: `[codex] Starting API call with model: ${this.model}`,
      },
    };

    try {
      const stream = this.client.createResponse({
        model: this.model,
        instructions: `You are an autonomous coding agent. Workspace: ${session.workspacePath}`,
        input: effectivePrompt,
      });

      let accumulatedText = "";

      for await (const event of stream) {
        // Check if cancelled
        if (state.abortController.signal.aborted) {
          state.status = "failed";
          yield {
            type: "status-change",
            timestamp: now(),
            payload: { status: "failed", reason: "cancelled" },
          };
          return;
        }

        switch (event.type) {
          case "response.output_text.delta": {
            const data = event.data as Record<string, unknown>;
            const delta =
              typeof data.delta === "string" ? data.delta : "";
            accumulatedText += delta;

            yield {
              type: "log",
              timestamp: now(),
              payload: { message: delta },
            };
            break;
          }

          case "response.output_text.done": {
            const data = event.data as Record<string, unknown>;
            const text =
              typeof data.text === "string"
                ? data.text
                : accumulatedText;

            yield {
              type: "log",
              timestamp: now(),
              payload: {
                message: `[codex] Output complete: ${text.slice(0, 100)}${text.length > 100 ? "..." : ""}`,
              },
            };
            break;
          }

          case "response.completed": {
            const data = event.data as Record<string, unknown>;

            // Extract response ID
            if (typeof data.id === "string") {
              state.responseId = data.id;
            }

            // Extract token usage
            if (
              typeof data.usage === "object" &&
              data.usage !== null
            ) {
              const usage = data.usage as Record<string, unknown>;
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

            state.status = "completed";
            yield {
              type: "status-change",
              timestamp: now(),
              payload: { status: "completed" },
            };
            break;
          }

          case "response.failed": {
            const data = event.data as Record<string, unknown>;
            const error =
              typeof data.error === "string"
                ? data.error
                : "Unknown API error";

            state.status = "failed";
            yield {
              type: "error",
              timestamp: now(),
              payload: { message: `[codex] API error: ${error}` },
            };
            yield {
              type: "status-change",
              timestamp: now(),
              payload: { status: "failed" },
            };
            break;
          }
        }
      }

      // If we consumed the entire stream without a completed/failed event,
      // treat it as completed
      if (state.status === "running") {
        state.status = "completed";
        yield {
          type: "status-change",
          timestamp: now(),
          payload: { status: "completed" },
        };
      }
    } catch (err: unknown) {
      state.status = "failed";
      const message =
        err instanceof Error ? err.message : String(err);

      yield {
        type: "error",
        timestamp: now(),
        payload: { message: `[codex] Error: ${message}` },
      };

      yield {
        type: "status-change",
        timestamp: now(),
        payload: { status: "failed" },
      };
    } finally {
      state.abortController = null;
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

    // Abort the in-progress stream
    if (state.abortController) {
      state.abortController.abort();
    }

    // Cancel the API response if we have a response ID
    if (state.responseId) {
      await this.client.cancelResponse(state.responseId);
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
