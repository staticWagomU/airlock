import { describe, expect, it } from "vitest";
import {
  claudeStreamEventSchema,
  type ClaudeStreamEvent,
} from "../schemas/claude-cli-stream.js";
import {
  openAICompletedDataSchema,
  openAIDeltaDataSchema,
  openAIDoneDataSchema,
  openAIFailedDataSchema,
  type OpenAICompletedData,
} from "../schemas/openai-response.js";

describe("claudeStreamEventSchema", () => {
  it("should parse event with content", () => {
    const event = { content: "Hello world" };
    const result = claudeStreamEventSchema.safeParse(event);
    expect(result.success).toBe(true);
    if (result.success) {
      expect(result.data.content).toBe("Hello world");
    }
  });

  it("should parse event with result", () => {
    const event = { result: "Task done" };
    const result = claudeStreamEventSchema.safeParse(event);
    expect(result.success).toBe(true);
    if (result.success) {
      expect(result.data.result).toBe("Task done");
    }
  });

  it("should parse event with usage", () => {
    const event = {
      content: "output",
      usage: { input_tokens: 100, output_tokens: 50 },
    };
    const result = claudeStreamEventSchema.safeParse(event);
    expect(result.success).toBe(true);
    if (result.success) {
      expect(result.data.usage?.input_tokens).toBe(100);
      expect(result.data.usage?.output_tokens).toBe(50);
    }
  });

  it("should allow extra fields (passthrough)", () => {
    const event = { content: "test", type: "assistant", model: "claude-4" };
    const result = claudeStreamEventSchema.safeParse(event);
    expect(result.success).toBe(true);
  });

  it("should parse empty object", () => {
    const result = claudeStreamEventSchema.safeParse({});
    expect(result.success).toBe(true);
  });

  it("should reject non-object", () => {
    expect(claudeStreamEventSchema.safeParse("string").success).toBe(false);
    expect(claudeStreamEventSchema.safeParse(42).success).toBe(false);
  });

  it("should reject usage with wrong types", () => {
    const event = {
      usage: { input_tokens: "not a number", output_tokens: 50 },
    };
    const result = claudeStreamEventSchema.safeParse(event);
    expect(result.success).toBe(false);
  });
});

describe("openAICompletedDataSchema", () => {
  it("should parse valid completed data", () => {
    const data = {
      id: "resp_abc123",
      usage: { input_tokens: 200, output_tokens: 100, total_tokens: 300 },
    };
    const result = openAICompletedDataSchema.safeParse(data);
    expect(result.success).toBe(true);
    if (result.success) {
      expect(result.data.id).toBe("resp_abc123");
      expect(result.data.usage.total_tokens).toBe(300);
    }
  });

  it("should reject missing id", () => {
    const data = {
      usage: { input_tokens: 200, output_tokens: 100, total_tokens: 300 },
    };
    expect(openAICompletedDataSchema.safeParse(data).success).toBe(false);
  });

  it("should reject missing usage", () => {
    const data = { id: "resp_abc123" };
    expect(openAICompletedDataSchema.safeParse(data).success).toBe(false);
  });
});

describe("openAIDeltaDataSchema", () => {
  it("should parse valid delta data", () => {
    const data = { delta: "some text" };
    const result = openAIDeltaDataSchema.safeParse(data);
    expect(result.success).toBe(true);
    if (result.success) {
      expect(result.data.delta).toBe("some text");
    }
  });

  it("should default to empty string for missing delta", () => {
    const result = openAIDeltaDataSchema.safeParse({});
    expect(result.success).toBe(true);
    if (result.success) {
      expect(result.data.delta).toBe("");
    }
  });
});

describe("openAIDoneDataSchema", () => {
  it("should parse valid done data", () => {
    const data = { text: "Final output" };
    const result = openAIDoneDataSchema.safeParse(data);
    expect(result.success).toBe(true);
    if (result.success) {
      expect(result.data.text).toBe("Final output");
    }
  });

  it("should default to empty string for missing text", () => {
    const result = openAIDoneDataSchema.safeParse({});
    expect(result.success).toBe(true);
    if (result.success) {
      expect(result.data.text).toBe("");
    }
  });
});

describe("openAIFailedDataSchema", () => {
  it("should parse valid failed data", () => {
    const data = { error: "Rate limit exceeded" };
    const result = openAIFailedDataSchema.safeParse(data);
    expect(result.success).toBe(true);
    if (result.success) {
      expect(result.data.error).toBe("Rate limit exceeded");
    }
  });

  it("should default to 'Unknown API error' for missing error", () => {
    const result = openAIFailedDataSchema.safeParse({});
    expect(result.success).toBe(true);
    if (result.success) {
      expect(result.data.error).toBe("Unknown API error");
    }
  });
});
