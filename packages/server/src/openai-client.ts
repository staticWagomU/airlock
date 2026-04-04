import type { OpenAIClient, OpenAIStreamEvent } from "./codex-runner.js";

/**
 * Parses a Server-Sent Events (SSE) stream and yields OpenAIStreamEvent objects.
 *
 * The SSE protocol uses double-newlines to separate events and `data: ` prefix
 * for the payload lines. The special `data: [DONE]` sentinel terminates the stream.
 *
 * Events from the OpenAI Responses API have a nested structure. This function
 * normalises them into the flat `OpenAIStreamEvent` shape that `CodexRunner`
 * expects (see codex-runner.ts).
 */
async function* parseSSEStream(
  body: ReadableStream<Uint8Array>,
): AsyncIterableIterator<OpenAIStreamEvent> {
  const reader = body.getReader();
  const decoder = new TextDecoder();
  let buffer = "";

  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;

      buffer += decoder.decode(value, { stream: true });
      const lines = buffer.split("\n");
      buffer = lines.pop() ?? ""; // Keep the last (possibly incomplete) line

      for (const line of lines) {
        if (!line.startsWith("data: ")) continue;

        const data = line.slice(6); // Remove "data: " prefix
        if (data === "[DONE]") return;

        try {
          const parsed = JSON.parse(data) as Record<string, unknown>;
          const event = mapRawEventToStreamEvent(parsed);
          if (event) yield event;
        } catch {
          // Skip unparseable lines (comments, malformed JSON, etc.)
        }
      }
    }
  } finally {
    reader.releaseLock();
  }
}

/**
 * Maps a raw SSE JSON object from the OpenAI Responses API into the
 * normalised `OpenAIStreamEvent` shape consumed by `CodexRunner`.
 *
 * The Responses API wraps completed/failed payloads inside a `response`
 * key, while delta/done events carry their payload at the top level.
 * This function flattens those differences.
 */
function mapRawEventToStreamEvent(
  raw: Record<string, unknown>,
): OpenAIStreamEvent | null {
  const type = raw.type as string | undefined;
  if (!type) return null;

  switch (type) {
    case "response.output_text.delta":
      return {
        type,
        data: { delta: (raw.delta as string) ?? "" },
      };

    case "response.output_text.done":
      return {
        type,
        data: { text: (raw.text as string) ?? "" },
      };

    case "response.completed": {
      const resp = raw.response as Record<string, unknown> | undefined;
      return {
        type,
        data: {
          id: resp?.id ?? "",
          usage: resp?.usage ?? {
            input_tokens: 0,
            output_tokens: 0,
            total_tokens: 0,
          },
        },
      };
    }

    case "response.failed": {
      const resp = raw.response as Record<string, unknown> | undefined;
      const errObj = resp?.error as
        | Record<string, unknown>
        | string
        | undefined;
      const errorMsg =
        typeof errObj === "string"
          ? errObj
          : typeof errObj === "object" && errObj !== null
            ? ((errObj.message as string) ?? "Unknown API error")
            : ((raw.error as string) ?? "Unknown API error");
      return {
        type,
        data: { error: errorMsg },
      };
    }

    default:
      // Unknown event types are silently ignored
      return null;
  }
}

/**
 * Real implementation of `OpenAIClient` that talks to the OpenAI Responses API
 * over HTTP (SSE streaming).
 *
 * The `fetchFn` constructor parameter enables dependency injection for testing
 * without hitting a real network endpoint.
 */
export class RealOpenAIClient implements OpenAIClient {
  private readonly apiKey: string;
  private readonly baseUrl: string;
  private readonly fetchFn: typeof fetch;

  constructor(options: {
    apiKey: string;
    baseUrl?: string;
    fetchFn?: typeof fetch;
  }) {
    this.apiKey = options.apiKey;
    this.baseUrl = options.baseUrl ?? "https://api.openai.com";
    this.fetchFn = options.fetchFn ?? fetch;
  }

  async *createResponse(params: {
    model: string;
    instructions: string;
    input: string;
  }): AsyncIterableIterator<OpenAIStreamEvent> {
    let response: Response;
    try {
      response = await this.fetchFn(`${this.baseUrl}/v1/responses`, {
        method: "POST",
        headers: {
          Authorization: `Bearer ${this.apiKey}`,
          "Content-Type": "application/json",
          Accept: "text/event-stream",
        },
        body: JSON.stringify({
          model: params.model,
          instructions: params.instructions,
          input: params.input,
          stream: true,
        }),
      });
    } catch (err: unknown) {
      // Network-level failure (DNS, connection refused, etc.)
      const message = err instanceof Error ? err.message : String(err);
      yield {
        type: "response.failed",
        data: { error: message },
      };
      return;
    }

    // HTTP-level errors (4xx / 5xx)
    if (!response.ok) {
      let detail = "";
      try {
        detail = await response.text();
      } catch {
        // ignore
      }
      yield {
        type: "response.failed",
        data: {
          error: `HTTP ${response.status} ${response.statusText}${detail ? `: ${detail}` : ""}`,
        },
      };
      return;
    }

    // No body to stream
    if (!response.body) return;

    yield* parseSSEStream(response.body);
  }

  async cancelResponse(responseId: string): Promise<void> {
    await this.fetchFn(`${this.baseUrl}/v1/responses/${responseId}/cancel`, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${this.apiKey}`,
        "Content-Type": "application/json",
      },
    });
  }
}
