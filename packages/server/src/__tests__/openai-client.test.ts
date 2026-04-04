import { describe, expect, it, vi } from "vitest";
import type { OpenAIStreamEvent } from "../codex-runner.js";
import { RealOpenAIClient } from "../openai-client.js";

// ---------------------------------------------------------------------------
// SSE mock helpers
// ---------------------------------------------------------------------------

/**
 * Creates a mock Response that returns an SSE text/event-stream body.
 * Each event object is serialised as `data: {...}\n\n`.
 * A final `data: [DONE]\n\n` sentinel is appended.
 */
function createSSEResponse(
  events: Array<{ type: string; [key: string]: unknown }>,
): Response {
  const lines =
    events.map((e) => `data: ${JSON.stringify(e)}`).join("\n\n") +
    "\n\ndata: [DONE]\n\n";

  const encoder = new TextEncoder();
  const stream = new ReadableStream<Uint8Array>({
    start(controller) {
      controller.enqueue(encoder.encode(lines));
      controller.close();
    },
  });

  return new Response(stream, {
    status: 200,
    headers: { "Content-Type": "text/event-stream" },
  });
}

/**
 * Creates a mock Response that returns chunked SSE data (simulating
 * real network chunking where a single event may arrive in multiple pieces).
 */
function createChunkedSSEResponse(
  events: Array<{ type: string; [key: string]: unknown }>,
): Response {
  const fullText =
    events.map((e) => `data: ${JSON.stringify(e)}`).join("\n\n") +
    "\n\ndata: [DONE]\n\n";

  const encoder = new TextEncoder();
  // Split into multiple small chunks to exercise the buffer logic
  const chunkSize = 15;
  const chunks: Uint8Array[] = [];
  for (let i = 0; i < fullText.length; i += chunkSize) {
    chunks.push(encoder.encode(fullText.slice(i, i + chunkSize)));
  }

  let idx = 0;
  const stream = new ReadableStream<Uint8Array>({
    pull(controller) {
      if (idx < chunks.length) {
        controller.enqueue(chunks[idx++]);
      } else {
        controller.close();
      }
    },
  });

  return new Response(stream, {
    status: 200,
    headers: { "Content-Type": "text/event-stream" },
  });
}

// ---------------------------------------------------------------------------
// collect helper
// ---------------------------------------------------------------------------

async function collectEvents(
  iter: AsyncIterableIterator<OpenAIStreamEvent>,
): Promise<OpenAIStreamEvent[]> {
  const result: OpenAIStreamEvent[] = [];
  for await (const e of iter) {
    result.push(e);
  }
  return result;
}

// ---------------------------------------------------------------------------
// Tests
// ---------------------------------------------------------------------------

describe("RealOpenAIClient", () => {
  // -----------------------------------------------------------------------
  // 1. Normal streaming
  // -----------------------------------------------------------------------
  describe("createResponse – normal streaming", () => {
    it("yields delta, done, and completed events in order", async () => {
      const mockFetch = vi.fn().mockResolvedValue(
        createSSEResponse([
          { type: "response.output_text.delta", delta: "Hello " },
          { type: "response.output_text.delta", delta: "world" },
          { type: "response.output_text.done", text: "Hello world" },
          {
            type: "response.completed",
            response: {
              id: "resp_abc123",
              usage: {
                input_tokens: 50,
                output_tokens: 20,
                total_tokens: 70,
              },
            },
          },
        ]),
      );

      const client = new RealOpenAIClient({
        apiKey: "sk-test",
        fetchFn: mockFetch as unknown as typeof fetch,
      });

      const events = await collectEvents(
        client.createResponse({
          model: "codex-mini-latest",
          instructions: "You are a coding agent.",
          input: "Fix the bug",
        }),
      );

      expect(events).toHaveLength(4);
      expect(events[0]).toEqual({
        type: "response.output_text.delta",
        data: { delta: "Hello " },
      });
      expect(events[1]).toEqual({
        type: "response.output_text.delta",
        data: { delta: "world" },
      });
      expect(events[2]).toEqual({
        type: "response.output_text.done",
        data: { text: "Hello world" },
      });
      expect(events[3]).toEqual({
        type: "response.completed",
        data: {
          id: "resp_abc123",
          usage: { input_tokens: 50, output_tokens: 20, total_tokens: 70 },
        },
      });
    });
  });

  // -----------------------------------------------------------------------
  // 2. Request parameters
  // -----------------------------------------------------------------------
  describe("createResponse – request parameters", () => {
    it("sends correct URL, headers, and body to fetch", async () => {
      const mockFetch = vi.fn().mockResolvedValue(
        createSSEResponse([
          {
            type: "response.completed",
            response: {
              id: "resp_x",
              usage: { input_tokens: 0, output_tokens: 0, total_tokens: 0 },
            },
          },
        ]),
      );

      const client = new RealOpenAIClient({
        apiKey: "sk-secret-key",
        fetchFn: mockFetch as unknown as typeof fetch,
      });

      // consume the iterator
      await collectEvents(
        client.createResponse({
          model: "gpt-4o",
          instructions: "Be helpful",
          input: "Hello",
        }),
      );

      expect(mockFetch).toHaveBeenCalledTimes(1);
      const [url, init] = mockFetch.mock.calls[0];

      expect(url).toBe("https://api.openai.com/v1/responses");
      expect(init.method).toBe("POST");
      expect(init.headers).toMatchObject({
        Authorization: "Bearer sk-secret-key",
        "Content-Type": "application/json",
        Accept: "text/event-stream",
      });

      const body = JSON.parse(init.body);
      expect(body).toEqual({
        model: "gpt-4o",
        instructions: "Be helpful",
        input: "Hello",
        stream: true,
      });
    });
  });

  // -----------------------------------------------------------------------
  // 3. cancelResponse
  // -----------------------------------------------------------------------
  describe("cancelResponse", () => {
    it("sends POST to the correct cancel endpoint", async () => {
      const mockFetch = vi
        .fn()
        .mockResolvedValue(new Response(null, { status: 200 }));

      const client = new RealOpenAIClient({
        apiKey: "sk-cancel-key",
        fetchFn: mockFetch as unknown as typeof fetch,
      });

      await client.cancelResponse("resp_abc123");

      expect(mockFetch).toHaveBeenCalledTimes(1);
      const [url, init] = mockFetch.mock.calls[0];
      expect(url).toBe(
        "https://api.openai.com/v1/responses/resp_abc123/cancel",
      );
      expect(init.method).toBe("POST");
      expect(init.headers).toMatchObject({
        Authorization: "Bearer sk-cancel-key",
        "Content-Type": "application/json",
      });
    });
  });

  // -----------------------------------------------------------------------
  // 4. HTTP errors
  // -----------------------------------------------------------------------
  describe("createResponse – HTTP errors", () => {
    it("yields response.failed event on 401 Unauthorized", async () => {
      const mockFetch = vi.fn().mockResolvedValue(
        new Response(
          JSON.stringify({ error: { message: "Invalid API key" } }),
          {
            status: 401,
            statusText: "Unauthorized",
          },
        ),
      );

      const client = new RealOpenAIClient({
        apiKey: "sk-bad",
        fetchFn: mockFetch as unknown as typeof fetch,
      });

      const events = await collectEvents(
        client.createResponse({
          model: "codex-mini-latest",
          instructions: "test",
          input: "test",
        }),
      );

      expect(events).toHaveLength(1);
      expect(events[0].type).toBe("response.failed");
      expect(events[0].data).toHaveProperty("error");
      expect((events[0].data as { error: string }).error).toContain("401");
    });

    it("yields response.failed event on 429 Rate Limit", async () => {
      const mockFetch = vi
        .fn()
        .mockResolvedValue(
          new Response(
            JSON.stringify({ error: { message: "Rate limit exceeded" } }),
            { status: 429, statusText: "Too Many Requests" },
          ),
        );

      const client = new RealOpenAIClient({
        apiKey: "sk-test",
        fetchFn: mockFetch as unknown as typeof fetch,
      });

      const events = await collectEvents(
        client.createResponse({
          model: "codex-mini-latest",
          instructions: "test",
          input: "test",
        }),
      );

      expect(events).toHaveLength(1);
      expect(events[0].type).toBe("response.failed");
      expect((events[0].data as { error: string }).error).toContain("429");
    });

    it("yields response.failed event on 500 Server Error", async () => {
      const mockFetch = vi.fn().mockResolvedValue(
        new Response("Internal Server Error", {
          status: 500,
          statusText: "Internal Server Error",
        }),
      );

      const client = new RealOpenAIClient({
        apiKey: "sk-test",
        fetchFn: mockFetch as unknown as typeof fetch,
      });

      const events = await collectEvents(
        client.createResponse({
          model: "codex-mini-latest",
          instructions: "test",
          input: "test",
        }),
      );

      expect(events).toHaveLength(1);
      expect(events[0].type).toBe("response.failed");
      expect((events[0].data as { error: string }).error).toContain("500");
    });
  });

  // -----------------------------------------------------------------------
  // 5. Empty stream
  // -----------------------------------------------------------------------
  describe("createResponse – empty stream", () => {
    it("returns no events when body is empty", async () => {
      const stream = new ReadableStream<Uint8Array>({
        start(controller) {
          controller.close();
        },
      });

      const mockFetch = vi.fn().mockResolvedValue(
        new Response(stream, {
          status: 200,
          headers: { "Content-Type": "text/event-stream" },
        }),
      );

      const client = new RealOpenAIClient({
        apiKey: "sk-test",
        fetchFn: mockFetch as unknown as typeof fetch,
      });

      const events = await collectEvents(
        client.createResponse({
          model: "codex-mini-latest",
          instructions: "test",
          input: "test",
        }),
      );

      expect(events).toHaveLength(0);
    });
  });

  // -----------------------------------------------------------------------
  // 6. [DONE] marker
  // -----------------------------------------------------------------------
  describe("createResponse – [DONE] marker", () => {
    it("stops yielding after [DONE] marker", async () => {
      // Build raw SSE with events after [DONE] — they should be ignored
      const encoder = new TextEncoder();
      const raw =
        `data: ${JSON.stringify({ type: "response.output_text.delta", delta: "before" })}\n\n` +
        "data: [DONE]\n\n" +
        `data: ${JSON.stringify({ type: "response.output_text.delta", delta: "after" })}\n\n`;

      const stream = new ReadableStream<Uint8Array>({
        start(controller) {
          controller.enqueue(encoder.encode(raw));
          controller.close();
        },
      });

      const mockFetch = vi.fn().mockResolvedValue(
        new Response(stream, {
          status: 200,
          headers: { "Content-Type": "text/event-stream" },
        }),
      );

      const client = new RealOpenAIClient({
        apiKey: "sk-test",
        fetchFn: mockFetch as unknown as typeof fetch,
      });

      const events = await collectEvents(
        client.createResponse({
          model: "codex-mini-latest",
          instructions: "test",
          input: "test",
        }),
      );

      expect(events).toHaveLength(1);
      expect((events[0].data as { delta: string }).delta).toBe("before");
    });
  });

  // -----------------------------------------------------------------------
  // 7. Malformed JSON
  // -----------------------------------------------------------------------
  describe("createResponse – malformed JSON", () => {
    it("skips lines with invalid JSON", async () => {
      const encoder = new TextEncoder();
      const raw =
        `data: ${JSON.stringify({ type: "response.output_text.delta", delta: "ok" })}\n\n` +
        "data: {this is not valid json}\n\n" +
        `data: ${JSON.stringify({ type: "response.output_text.done", text: "ok" })}\n\n` +
        "data: [DONE]\n\n";

      const stream = new ReadableStream<Uint8Array>({
        start(controller) {
          controller.enqueue(encoder.encode(raw));
          controller.close();
        },
      });

      const mockFetch = vi.fn().mockResolvedValue(
        new Response(stream, {
          status: 200,
          headers: { "Content-Type": "text/event-stream" },
        }),
      );

      const client = new RealOpenAIClient({
        apiKey: "sk-test",
        fetchFn: mockFetch as unknown as typeof fetch,
      });

      const events = await collectEvents(
        client.createResponse({
          model: "codex-mini-latest",
          instructions: "test",
          input: "test",
        }),
      );

      // Invalid JSON line should be silently skipped
      expect(events).toHaveLength(2);
      expect(events[0].type).toBe("response.output_text.delta");
      expect(events[1].type).toBe("response.output_text.done");
    });
  });

  // -----------------------------------------------------------------------
  // 8. Custom baseUrl
  // -----------------------------------------------------------------------
  describe("createResponse – custom baseUrl", () => {
    it("uses custom baseUrl for requests", async () => {
      const mockFetch = vi.fn().mockResolvedValue(
        createSSEResponse([
          {
            type: "response.completed",
            response: {
              id: "resp_custom",
              usage: { input_tokens: 0, output_tokens: 0, total_tokens: 0 },
            },
          },
        ]),
      );

      const client = new RealOpenAIClient({
        apiKey: "sk-test",
        baseUrl: "https://custom.openai.example.com",
        fetchFn: mockFetch as unknown as typeof fetch,
      });

      await collectEvents(
        client.createResponse({
          model: "codex-mini-latest",
          instructions: "test",
          input: "test",
        }),
      );

      const [url] = mockFetch.mock.calls[0];
      expect(url).toBe("https://custom.openai.example.com/v1/responses");
    });

    it("uses custom baseUrl for cancelResponse", async () => {
      const mockFetch = vi
        .fn()
        .mockResolvedValue(new Response(null, { status: 200 }));

      const client = new RealOpenAIClient({
        apiKey: "sk-test",
        baseUrl: "https://custom.openai.example.com",
        fetchFn: mockFetch as unknown as typeof fetch,
      });

      await client.cancelResponse("resp_xyz");

      const [url] = mockFetch.mock.calls[0];
      expect(url).toBe(
        "https://custom.openai.example.com/v1/responses/resp_xyz/cancel",
      );
    });
  });

  // -----------------------------------------------------------------------
  // 9. Token usage propagation
  // -----------------------------------------------------------------------
  describe("createResponse – token usage propagation", () => {
    it("extracts usage from response.completed and exposes in data", async () => {
      const mockFetch = vi.fn().mockResolvedValue(
        createSSEResponse([
          {
            type: "response.completed",
            response: {
              id: "resp_usage",
              usage: {
                input_tokens: 1500,
                output_tokens: 800,
                total_tokens: 2300,
              },
            },
          },
        ]),
      );

      const client = new RealOpenAIClient({
        apiKey: "sk-test",
        fetchFn: mockFetch as unknown as typeof fetch,
      });

      const events = await collectEvents(
        client.createResponse({
          model: "codex-mini-latest",
          instructions: "test",
          input: "test",
        }),
      );

      expect(events).toHaveLength(1);
      expect(events[0].type).toBe("response.completed");
      const data = events[0].data as {
        id: string;
        usage: {
          input_tokens: number;
          output_tokens: number;
          total_tokens: number;
        };
      };
      expect(data.id).toBe("resp_usage");
      expect(data.usage.input_tokens).toBe(1500);
      expect(data.usage.output_tokens).toBe(800);
      expect(data.usage.total_tokens).toBe(2300);
    });
  });

  // -----------------------------------------------------------------------
  // 10. Chunked delivery (buffer handling)
  // -----------------------------------------------------------------------
  describe("createResponse – chunked SSE delivery", () => {
    it("handles events split across multiple chunks", async () => {
      const mockFetch = vi.fn().mockResolvedValue(
        createChunkedSSEResponse([
          { type: "response.output_text.delta", delta: "chunk1" },
          { type: "response.output_text.delta", delta: "chunk2" },
          {
            type: "response.completed",
            response: {
              id: "resp_chunked",
              usage: {
                input_tokens: 10,
                output_tokens: 5,
                total_tokens: 15,
              },
            },
          },
        ]),
      );

      const client = new RealOpenAIClient({
        apiKey: "sk-test",
        fetchFn: mockFetch as unknown as typeof fetch,
      });

      const events = await collectEvents(
        client.createResponse({
          model: "codex-mini-latest",
          instructions: "test",
          input: "test",
        }),
      );

      expect(events).toHaveLength(3);
      expect(events[0].type).toBe("response.output_text.delta");
      expect(events[1].type).toBe("response.output_text.delta");
      expect(events[2].type).toBe("response.completed");
    });
  });

  // -----------------------------------------------------------------------
  // 11. response.failed in SSE stream
  // -----------------------------------------------------------------------
  describe("createResponse – response.failed in stream", () => {
    it("yields response.failed event from SSE stream", async () => {
      const mockFetch = vi.fn().mockResolvedValue(
        createSSEResponse([
          {
            type: "response.failed",
            response: { error: { message: "Context length exceeded" } },
          },
        ]),
      );

      const client = new RealOpenAIClient({
        apiKey: "sk-test",
        fetchFn: mockFetch as unknown as typeof fetch,
      });

      const events = await collectEvents(
        client.createResponse({
          model: "codex-mini-latest",
          instructions: "test",
          input: "test",
        }),
      );

      expect(events).toHaveLength(1);
      expect(events[0].type).toBe("response.failed");
    });
  });

  // -----------------------------------------------------------------------
  // 11b. HTTP error body text inclusion
  // -----------------------------------------------------------------------
  describe("createResponse – HTTP error body text inclusion", () => {
    it("HTTP エラーの body テキストがエラーメッセージに含まれる", async () => {
      const mockFetch = vi.fn().mockResolvedValue(
        new Response("Invalid API Key", {
          status: 401,
          statusText: "Unauthorized",
        }),
      );

      const client = new RealOpenAIClient({
        apiKey: "sk-bad",
        fetchFn: mockFetch as unknown as typeof fetch,
      });

      const events = await collectEvents(
        client.createResponse({
          model: "codex-mini-latest",
          instructions: "test",
          input: "test",
        }),
      );

      expect(events).toHaveLength(1);
      expect(events[0].type).toBe("response.failed");
      const error = (events[0].data as { error: string }).error;
      expect(error).toBe("HTTP 401 Unauthorized: Invalid API Key");
    });

    it("HTTP エラーの body が JSON の場合もテキストとして含まれる", async () => {
      const jsonBody = JSON.stringify({
        error: { message: "Rate limit exceeded" },
      });
      const mockFetch = vi.fn().mockResolvedValue(
        new Response(jsonBody, {
          status: 429,
          statusText: "Too Many Requests",
        }),
      );

      const client = new RealOpenAIClient({
        apiKey: "sk-test",
        fetchFn: mockFetch as unknown as typeof fetch,
      });

      const events = await collectEvents(
        client.createResponse({
          model: "codex-mini-latest",
          instructions: "test",
          input: "test",
        }),
      );

      expect(events).toHaveLength(1);
      expect(events[0].type).toBe("response.failed");
      const error = (events[0].data as { error: string }).error;
      expect(error).toContain("429");
      expect(error).toContain("Too Many Requests");
      expect(error).toContain("Rate limit exceeded");
    });

    it("response.text() が例外を投げた場合でもエラーイベントは生成される", async () => {
      // Create a Response-like object where text() throws
      const fakeResponse = {
        ok: false,
        status: 500,
        statusText: "Internal Server Error",
        text: () => {
          throw new Error("body stream already consumed");
        },
        body: null,
        headers: new Headers(),
      } as unknown as Response;

      const mockFetch = vi.fn().mockResolvedValue(fakeResponse);

      const client = new RealOpenAIClient({
        apiKey: "sk-test",
        fetchFn: mockFetch as unknown as typeof fetch,
      });

      const events = await collectEvents(
        client.createResponse({
          model: "codex-mini-latest",
          instructions: "test",
          input: "test",
        }),
      );

      expect(events).toHaveLength(1);
      expect(events[0].type).toBe("response.failed");
      const error = (events[0].data as { error: string }).error;
      expect(error).toBe("HTTP 500 Internal Server Error");
      // body テキストが含まれないことを確認（コロン以降がない）
      expect(error).not.toContain(":");
    });
  });

  // -----------------------------------------------------------------------
  // 12. Fetch throws (network error)
  // -----------------------------------------------------------------------
  describe("createResponse – network error", () => {
    it("yields response.failed event when fetch throws", async () => {
      const mockFetch = vi
        .fn()
        .mockRejectedValue(new Error("Network connection refused"));

      const client = new RealOpenAIClient({
        apiKey: "sk-test",
        fetchFn: mockFetch as unknown as typeof fetch,
      });

      const events = await collectEvents(
        client.createResponse({
          model: "codex-mini-latest",
          instructions: "test",
          input: "test",
        }),
      );

      expect(events).toHaveLength(1);
      expect(events[0].type).toBe("response.failed");
      expect((events[0].data as { error: string }).error).toContain(
        "Network connection refused",
      );
    });
  });

  // -----------------------------------------------------------------------
  // 13. Missing body (null body on 200)
  // -----------------------------------------------------------------------
  describe("createResponse – null body on 200", () => {
    it("returns no events when response body is null", async () => {
      const mockFetch = vi.fn().mockResolvedValue(
        new Response(null, {
          status: 200,
          headers: { "Content-Type": "text/event-stream" },
        }),
      );

      const client = new RealOpenAIClient({
        apiKey: "sk-test",
        fetchFn: mockFetch as unknown as typeof fetch,
      });

      const events = await collectEvents(
        client.createResponse({
          model: "codex-mini-latest",
          instructions: "test",
          input: "test",
        }),
      );

      expect(events).toHaveLength(0);
    });
  });
});
