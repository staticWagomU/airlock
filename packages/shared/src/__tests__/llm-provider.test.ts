import { describe, expect, it } from "vitest";
import {
  type ModelRef,
  modelRefSchema,
  type LLMApiType,
  llmApiTypeSchema,
  type LLMAuthMode,
  llmAuthModeSchema,
  type LLMModelDefinition,
  llmModelDefinitionSchema,
  type LLMProviderConfig,
  llmProviderConfigSchema,
} from "../llm-provider.js";

describe("LLM Provider Types", () => {
  describe("modelRefSchema", () => {
    it("should accept valid 'provider/model' format", () => {
      const result = modelRefSchema.parse("openai/gpt-4o");
      expect(result).toBe("openai/gpt-4o");
    });

    it("should accept model refs with multiple path segments", () => {
      const result = modelRefSchema.parse("anthropic/claude-opus-4-20250514");
      expect(result).toBe("anthropic/claude-opus-4-20250514");
    });

    it("should accept model refs with nested paths", () => {
      const result = modelRefSchema.parse("openai/gpt-4o-mini");
      expect(result).toBe("openai/gpt-4o-mini");
    });

    it("should reject strings without a slash", () => {
      expect(() => modelRefSchema.parse("gpt4o")).toThrow();
    });

    it("should reject empty string", () => {
      expect(() => modelRefSchema.parse("")).toThrow();
    });

    it("should reject strings with empty provider (before slash)", () => {
      expect(() => modelRefSchema.parse("/model")).toThrow();
    });

    it("should reject strings with empty model (after slash)", () => {
      expect(() => modelRefSchema.parse("provider/")).toThrow();
    });

    it("should reject non-string values", () => {
      expect(() => modelRefSchema.parse(123)).toThrow();
      expect(() => modelRefSchema.parse(null)).toThrow();
    });
  });

  describe("llmApiTypeSchema", () => {
    it("should accept 'openai-completions'", () => {
      expect(llmApiTypeSchema.parse("openai-completions")).toBe("openai-completions");
    });

    it("should accept 'openai-responses'", () => {
      expect(llmApiTypeSchema.parse("openai-responses")).toBe("openai-responses");
    });

    it("should accept 'anthropic-messages'", () => {
      expect(llmApiTypeSchema.parse("anthropic-messages")).toBe("anthropic-messages");
    });

    it("should reject invalid api type", () => {
      expect(() => llmApiTypeSchema.parse("google-gemini")).toThrow();
    });

    it("should reject empty string", () => {
      expect(() => llmApiTypeSchema.parse("")).toThrow();
    });
  });

  describe("llmAuthModeSchema", () => {
    it("should accept 'api-key'", () => {
      expect(llmAuthModeSchema.parse("api-key")).toBe("api-key");
    });

    it("should accept 'oauth'", () => {
      expect(llmAuthModeSchema.parse("oauth")).toBe("oauth");
    });

    it("should accept 'token'", () => {
      expect(llmAuthModeSchema.parse("token")).toBe("token");
    });

    it("should reject invalid auth mode", () => {
      expect(() => llmAuthModeSchema.parse("basic")).toThrow();
    });
  });

  describe("llmModelDefinitionSchema", () => {
    it("should accept minimal input (id only)", () => {
      const result = llmModelDefinitionSchema.parse({ id: "gpt-4o" });
      expect(result).toEqual({ id: "gpt-4o" });
    });

    it("should accept full input with all optional fields", () => {
      const full = {
        id: "gpt-4o",
        contextWindow: 128000,
        maxTokens: 4096,
      };
      const result = llmModelDefinitionSchema.parse(full);
      expect(result).toEqual(full);
    });

    it("should leave optional fields as undefined when not provided", () => {
      const result = llmModelDefinitionSchema.parse({ id: "gpt-4o" });
      expect(result.contextWindow).toBeUndefined();
      expect(result.maxTokens).toBeUndefined();
    });

    it("should reject missing id", () => {
      expect(() => llmModelDefinitionSchema.parse({})).toThrow();
    });

    it("should reject non-number contextWindow", () => {
      expect(() =>
        llmModelDefinitionSchema.parse({ id: "gpt-4o", contextWindow: "large" }),
      ).toThrow();
    });

    it("should reject non-number maxTokens", () => {
      expect(() =>
        llmModelDefinitionSchema.parse({ id: "gpt-4o", maxTokens: "many" }),
      ).toThrow();
    });
  });

  describe("llmProviderConfigSchema", () => {
    const validConfig: LLMProviderConfig = {
      id: "openai",
      api: "openai-completions",
      baseUrl: "https://api.openai.com/v1",
      auth: "api-key",
      models: [{ id: "gpt-4o", contextWindow: 128000, maxTokens: 4096 }],
    };

    it("should accept a valid full provider config", () => {
      const result = llmProviderConfigSchema.parse(validConfig);
      expect(result).toEqual(validConfig);
    });

    it("should accept config with minimal model definitions", () => {
      const config = {
        id: "anthropic",
        api: "anthropic-messages",
        baseUrl: "https://api.anthropic.com",
        auth: "api-key",
        models: [{ id: "claude-opus-4-20250514" }],
      };
      const result = llmProviderConfigSchema.parse(config);
      expect(result.models).toHaveLength(1);
      expect(result.models[0].id).toBe("claude-opus-4-20250514");
    });

    it("should accept config with empty models array", () => {
      const config = {
        id: "custom",
        api: "openai-responses",
        baseUrl: "https://custom.api.com",
        auth: "oauth",
        models: [],
      };
      expect(() => llmProviderConfigSchema.parse(config)).not.toThrow();
    });

    it("should reject missing required fields", () => {
      expect(() => llmProviderConfigSchema.parse({})).toThrow();
      expect(() =>
        llmProviderConfigSchema.parse({ id: "openai" }),
      ).toThrow();
    });

    it("should reject invalid api type in config", () => {
      expect(() =>
        llmProviderConfigSchema.parse({ ...validConfig, api: "invalid" }),
      ).toThrow();
    });

    it("should reject invalid auth mode in config", () => {
      expect(() =>
        llmProviderConfigSchema.parse({ ...validConfig, auth: "none" }),
      ).toThrow();
    });

    it("should reject invalid model in models array", () => {
      expect(() =>
        llmProviderConfigSchema.parse({
          ...validConfig,
          models: [{ contextWindow: 128000 }],
        }),
      ).toThrow();
    });

    it("should accept multiple models", () => {
      const config = {
        ...validConfig,
        models: [
          { id: "gpt-4o", contextWindow: 128000, maxTokens: 4096 },
          { id: "gpt-4o-mini", contextWindow: 128000, maxTokens: 16384 },
          { id: "o3-mini" },
        ],
      };
      const result = llmProviderConfigSchema.parse(config);
      expect(result.models).toHaveLength(3);
    });
  });
});
