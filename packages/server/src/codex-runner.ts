import type {
  AgentEvent,
  AgentRunnerInitOptions,
  AgentSession,
  ApprovalPolicy,
  BaseSessionState,
  SandboxMode,
  TaskMarkdown,
} from "@symphony/shared";
import { BaseAgentRunner } from "./base-agent-runner.js";
import {
  openAICompletedDataSchema,
  openAIDeltaDataSchema,
  openAIDoneDataSchema,
  openAIFailedDataSchema,
} from "./schemas/openai-response.js";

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
 * Extends BaseSessionState with API-specific fields.
 */
interface CodexSessionState extends BaseSessionState {
  responseId: string | null;
  abortController: AbortController | null;
  approvalPolicy?: ApprovalPolicy;
  sandboxMode?: SandboxMode;
}

/**
 * AgentRunner implementation that uses the OpenAI Responses API (Codex).
 *
 * Uses an injected OpenAIClient interface, defaulting to MockOpenAIClient
 * for development. Replace with a real client for production use.
 */
export class CodexRunner extends BaseAgentRunner<CodexSessionState> {
  private readonly client: OpenAIClient;
  private readonly model: string;

  constructor(
    client: OpenAIClient = new MockOpenAIClient(),
    model = "codex-mini-latest",
    options?: { gcIntervalMs?: number; gcTtlMs?: number },
  ) {
    super(options);
    this.client = client;
    this.model = model;
  }

  protected createInitialState(session: AgentSession): CodexSessionState {
    return {
      session,
      status: "running",
      tokenUsage: { input: 0, output: 0, total: 0 },
      responseId: null,
      abortController: null,
    };
  }

  override async initialize(
    workspace: string,
    task: TaskMarkdown,
    options?: AgentRunnerInitOptions,
  ): Promise<AgentSession> {
    const session = await super.initialize(workspace, task, options);
    const state = this.sessions.get(session.sessionId);
    if (state) {
      state.approvalPolicy = options?.approvalPolicy;
      state.sandboxMode = options?.sandboxMode;
    }
    return session;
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

    state.abortController = new AbortController();

    yield {
      type: "log",
      timestamp: now(),
      payload: {
        message: `[codex] Starting API call with model: ${this.model}`,
      },
    };

    try {
      // SPEC §10.5: Include sandbox mode in instructions
      const sandboxInfo = state.sandboxMode
        ? ` Sandbox mode: ${state.sandboxMode}.`
        : "";
      const instructions = `You are an autonomous coding agent. Workspace: ${session.workspacePath}${sandboxInfo}`;

      const stream = this.client.createResponse({
        model: this.model,
        instructions,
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
            const parsed = openAIDeltaDataSchema.safeParse(event.data);
            const delta = parsed.success ? parsed.data.delta : "";
            accumulatedText += delta;

            yield {
              type: "log",
              timestamp: now(),
              payload: { message: delta },
            };
            break;
          }

          case "response.output_text.done": {
            const parsed = openAIDoneDataSchema.safeParse(event.data);
            const text = parsed.success ? parsed.data.text : accumulatedText;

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
            const parsed = openAICompletedDataSchema.safeParse(event.data);

            if (parsed.success) {
              state.responseId = parsed.data.id;

              const { input_tokens, output_tokens } = parsed.data.usage;

              state.tokenUsage.input += input_tokens;
              state.tokenUsage.output += output_tokens;
              state.tokenUsage.total += input_tokens + output_tokens;

              yield {
                type: "token-usage",
                timestamp: now(),
                payload: {
                  input: input_tokens,
                  output: output_tokens,
                  total: input_tokens + output_tokens,
                },
              };
            }

            state.status = "completed";
            state.completedAt = Date.now();
            yield {
              type: "status-change",
              timestamp: now(),
              payload: { status: "completed" },
            };
            break;
          }

          case "response.failed": {
            const parsed = openAIFailedDataSchema.safeParse(event.data);
            const error = parsed.success
              ? parsed.data.error
              : "Unknown API error";

            state.status = "failed";
            state.completedAt = Date.now();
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
        state.completedAt = Date.now();
        yield {
          type: "status-change",
          timestamp: now(),
          payload: { status: "completed" },
        };
      }
    } catch (err: unknown) {
      state.status = "failed";
      state.completedAt = Date.now();
      const message = err instanceof Error ? err.message : String(err);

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

  protected async doCancel(state: CodexSessionState): Promise<void> {
    if (state.abortController) {
      state.abortController.abort();
    }
    if (state.responseId) {
      await this.client.cancelResponse(state.responseId);
    }
  }
}
