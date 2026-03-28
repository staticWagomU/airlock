import type { InboxEntry } from "@symphony/shared";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { LLMTriageClient, LLMTriageContext, LLMTriageResponse } from "../llm-triage-client.js";
import { MockLLMTriageClient, OpenAITriageClient } from "../llm-triage-client.js";
import { TriageEngine } from "../triage-engine.js";

describe("TriageEngine", () => {
  const engine = new TriageEngine();

  it("should return high confidence AI suggestion for @ai tagged entries", async () => {
    const entry: InboxEntry = {
      description: "Fix the bug",
      mode: "ai",
      repo: "my-app",
      raw: "Fix the bug @repo:my-app @ai",
    };

    const result = await engine.analyze(entry);
    expect(result.suggestion).toBe("ai");
    expect(result.confidence).toBe("high");
    expect(result.reason).toBe("Explicit @ai tag");
    expect(result.entry).toBe(entry);
  });

  it("should return high confidence human suggestion for @human tagged entries", async () => {
    const entry: InboxEntry = {
      description: "Review the design",
      mode: "human",
      raw: "Review the design @human",
    };

    const result = await engine.analyze(entry);
    expect(result.suggestion).toBe("human");
    expect(result.confidence).toBe("high");
    expect(result.reason).toBe("Explicit @human tag");
  });

  it("should return medium confidence AI suggestion for entries with repo", async () => {
    const entry: InboxEntry = {
      description: "Add tests",
      repo: "backend",
      raw: "Add tests @repo:backend",
    };

    const result = await engine.analyze(entry);
    expect(result.suggestion).toBe("ai");
    expect(result.confidence).toBe("medium");
    expect(result.reason).toBe("Has specific repo target");
  });

  it("should return low confidence human suggestion for unclear entries", async () => {
    const entry: InboxEntry = {
      description: "Do something",
      raw: "Do something",
    };

    const result = await engine.analyze(entry);
    expect(result.suggestion).toBe("human");
    expect(result.confidence).toBe("low");
    expect(result.reason).toBe("Unclear task, human review recommended");
  });

  it("should prioritize @ai mode over repo presence", async () => {
    const entry: InboxEntry = {
      description: "Fix it",
      mode: "ai",
      repo: "my-repo",
      raw: "Fix it @repo:my-repo @ai",
    };

    const result = await engine.analyze(entry);
    expect(result.suggestion).toBe("ai");
    expect(result.confidence).toBe("high");
  });

  it("should recommend human for empty description", async () => {
    const entry: InboxEntry = {
      description: "",
      raw: "@ai",
      mode: "ai",
    };

    const result = await engine.analyze(entry);
    expect(result.suggestion).toBe("human");
    expect(result.confidence).toBe("low");
    expect(result.reason.toLowerCase()).toContain("empty");
  });

  it("should prioritize @human over @ai when both are present (last explicit tag wins)", async () => {
    // When InboxEntry has mode set, it is already resolved.
    // But if somehow both conceptually exist, explicit @human takes priority.
    const entry: InboxEntry = {
      description: "ambiguous task",
      mode: "human",
      repo: "my-repo",
      raw: "ambiguous task @repo:my-repo @ai @human",
    };

    const result = await engine.analyze(entry);
    expect(result.suggestion).toBe("human");
    expect(result.confidence).toBe("high");
  });

  it("should prioritize explicit @human tag over repo-based ai suggestion", async () => {
    const entry: InboxEntry = {
      description: "Deploy the app",
      mode: "human",
      repo: "production",
      raw: "Deploy the app @repo:production @human",
    };

    const result = await engine.analyze(entry);
    expect(result.suggestion).toBe("human");
    expect(result.confidence).toBe("high");
    expect(result.reason).toBe("Explicit @human tag");
  });
});

describe("TriageEngine with LLM client", () => {
  it("uses LLM client for analysis when no explicit tags", async () => {
    const llmClient = new MockLLMTriageClient();
    const engine = new TriageEngine(llmClient);

    const entry: InboxEntry = {
      description: "fix bug in authentication module",
      raw: "fix bug in authentication module",
    };

    const result = await engine.analyze(entry);

    // Without LLM client this would fall through to rule-based "human/low"
    // because there's no repo and no explicit tag.
    // With MockLLMTriageClient, "fix bug" is a strong AI keyword so it should
    // return an AI suggestion with an LLM-derived reason.
    expect(result.suggestion).toBe("ai");
    expect(result.reason).toContain("LLM analysis");
    expect(result.entry).toBe(entry);
  });

  it("uses explicit @ai tag even when LLM client is provided", async () => {
    const llmClient = new MockLLMTriageClient();
    const engine = new TriageEngine(llmClient);

    const entry: InboxEntry = {
      description: "discuss the architecture design with team",
      mode: "ai",
      raw: "discuss the architecture design with team @ai",
    };

    const result = await engine.analyze(entry);

    // Explicit @ai tag should take priority even though the description
    // contains human-related keywords that MockLLMTriageClient would pick up.
    expect(result.suggestion).toBe("ai");
    expect(result.confidence).toBe("high");
    expect(result.reason).toBe("Explicit @ai tag");
  });

  it("falls back to rules when LLM client throws error", async () => {
    const failingClient: LLMTriageClient = {
      async analyze(
        _description: string,
        _context: LLMTriageContext,
      ): Promise<LLMTriageResponse> {
        throw new Error("LLM service unavailable");
      },
    };
    const engine = new TriageEngine(failingClient);

    // Entry WITH repo but no explicit tags — rule-based should return
    // "ai" / "medium" / "Has specific repo target"
    const entryWithRepo: InboxEntry = {
      description: "Add tests for the API",
      repo: "backend",
      raw: "Add tests for the API @repo:backend",
    };

    const resultWithRepo = await engine.analyze(entryWithRepo);
    expect(resultWithRepo.suggestion).toBe("ai");
    expect(resultWithRepo.confidence).toBe("medium");
    expect(resultWithRepo.reason).toBe("Has specific repo target");

    // Entry WITHOUT repo and no explicit tags — rule-based should return
    // "human" / "low" / "Unclear task, human review recommended"
    const entryWithoutRepo: InboxEntry = {
      description: "Do something vague",
      raw: "Do something vague",
    };

    const resultWithoutRepo = await engine.analyze(entryWithoutRepo);
    expect(resultWithoutRepo.suggestion).toBe("human");
    expect(resultWithoutRepo.confidence).toBe("low");
    expect(resultWithoutRepo.reason).toBe(
      "Unclear task, human review recommended",
    );
  });
});

describe("MockLLMTriageClient", () => {
  const client = new MockLLMTriageClient();

  it("suggests AI for coding-related descriptions", async () => {
    const result = await client.analyze(
      "fix bug in the authentication login module",
      {},
    );

    // "fix bug" is an exact substring match in AI_STRONG_KEYWORDS
    expect(result.suggestion).toBe("ai");
    expect(result.confidence).not.toBe("low");
    expect(result.reason).toContain("LLM analysis");
  });

  it("suggests human for discussion-related descriptions", async () => {
    const result = await client.analyze(
      "discuss the architecture design with team",
      {},
    );

    // "discuss" and "architecture decision" are HUMAN_STRONG_KEYWORDS
    expect(result.suggestion).toBe("human");
    expect(result.reason).toContain("LLM analysis");
  });
});

describe("OpenAITriageClient", () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("parses valid API response and returns triage result", async () => {
    const mockResponse = {
      ok: true,
      json: async () => ({
        choices: [
          {
            message: {
              content: JSON.stringify({
                suggestion: "ai",
                confidence: "high",
                reason: "Simple refactoring task",
              }),
            },
          },
        ],
      }),
    };

    vi.spyOn(globalThis, "fetch").mockResolvedValue(
      mockResponse as unknown as Response,
    );

    const client = new OpenAITriageClient("test-api-key");
    const result = await client.analyze("refactor the auth module", {
      repo: "backend",
    });

    expect(result.suggestion).toBe("ai");
    expect(result.confidence).toBe("high");
    expect(result.reason).toBe("Simple refactoring task");

    expect(globalThis.fetch).toHaveBeenCalledTimes(1);
    const [url, options] = vi.mocked(globalThis.fetch).mock.calls[0];
    expect(url).toBe("https://api.openai.com/v1/chat/completions");
    expect((options?.headers as Record<string, string>).Authorization).toBe(
      "Bearer test-api-key",
    );
  });

  it("throws on API error (non-ok response)", async () => {
    vi.spyOn(globalThis, "fetch").mockResolvedValue({
      ok: false,
      status: 429,
      statusText: "Too Many Requests",
    } as unknown as Response);

    const client = new OpenAITriageClient("test-api-key");
    await expect(
      client.analyze("some task", {}),
    ).rejects.toThrow("OpenAI API error: 429 Too Many Requests");
  });

  it("throws on invalid JSON from model", async () => {
    const mockResponse = {
      ok: true,
      json: async () => ({
        choices: [
          {
            message: {
              content: "This is not valid JSON",
            },
          },
        ],
      }),
    };

    vi.spyOn(globalThis, "fetch").mockResolvedValue(
      mockResponse as unknown as Response,
    );

    const client = new OpenAITriageClient("test-api-key");
    await expect(
      client.analyze("some task", {}),
    ).rejects.toThrow();
  });

  it("throws on schema validation failure", async () => {
    const mockResponse = {
      ok: true,
      json: async () => ({
        choices: [
          {
            message: {
              content: JSON.stringify({
                suggestion: "maybe",
                confidence: "super-high",
                reason: "test",
              }),
            },
          },
        ],
      }),
    };

    vi.spyOn(globalThis, "fetch").mockResolvedValue(
      mockResponse as unknown as Response,
    );

    const client = new OpenAITriageClient("test-api-key");
    await expect(
      client.analyze("some task", {}),
    ).rejects.toThrow();
  });

  it("uses custom model when provided", async () => {
    const mockResponse = {
      ok: true,
      json: async () => ({
        choices: [
          {
            message: {
              content: JSON.stringify({
                suggestion: "human",
                confidence: "low",
                reason: "Complex task",
              }),
            },
          },
        ],
      }),
    };

    vi.spyOn(globalThis, "fetch").mockResolvedValue(
      mockResponse as unknown as Response,
    );

    const client = new OpenAITriageClient("key", "gpt-4o");
    await client.analyze("complex task", {});

    const body = JSON.parse(
      vi.mocked(globalThis.fetch).mock.calls[0][1]?.body as string,
    );
    expect(body.model).toBe("gpt-4o");
  });
});
