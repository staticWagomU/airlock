import { describe, expect, it } from "vitest";
import {
  agentMessageRoleSchema,
  agentMessageSchema,
  contextCompressorConfigSchema,
} from "../context-compressor.js";

describe("ContextCompressor schemas", () => {
  describe("contextCompressorConfigSchema", () => {
    it("should provide all defaults for empty input", () => {
      const result = contextCompressorConfigSchema.parse({});
      expect(result.compressThreshold).toBe(80_000);
      expect(result.maxContextSize).toBe(100_000);
      expect(result.keepRecentCount).toBe(10);
    });

    it("should accept fully specified config", () => {
      const config = {
        compressThreshold: 50_000,
        maxContextSize: 60_000,
        keepRecentCount: 5,
      };
      expect(contextCompressorConfigSchema.parse(config)).toEqual(config);
    });

    it("should accept partial config and fill defaults", () => {
      const result = contextCompressorConfigSchema.parse({
        compressThreshold: 40_000,
      });
      expect(result.compressThreshold).toBe(40_000);
      expect(result.maxContextSize).toBe(100_000);
      expect(result.keepRecentCount).toBe(10);
    });

    it("should reject non-positive compressThreshold", () => {
      expect(() =>
        contextCompressorConfigSchema.parse({ compressThreshold: 0 }),
      ).toThrow();
      expect(() =>
        contextCompressorConfigSchema.parse({ compressThreshold: -1 }),
      ).toThrow();
    });

    it("should reject non-positive maxContextSize", () => {
      expect(() =>
        contextCompressorConfigSchema.parse({ maxContextSize: 0 }),
      ).toThrow();
    });

    it("should reject non-positive keepRecentCount", () => {
      expect(() =>
        contextCompressorConfigSchema.parse({ keepRecentCount: 0 }),
      ).toThrow();
    });
  });

  describe("agentMessageRoleSchema", () => {
    it("should accept all valid roles", () => {
      for (const role of ["system", "user", "assistant", "tool"]) {
        expect(agentMessageRoleSchema.parse(role)).toBe(role);
      }
    });

    it("should reject invalid role", () => {
      expect(() => agentMessageRoleSchema.parse("function")).toThrow();
    });
  });

  describe("agentMessageSchema", () => {
    it("should validate a minimal message", () => {
      const msg = { role: "user", content: "Hello" };
      expect(agentMessageSchema.parse(msg)).toEqual(msg);
    });

    it("should validate a message with timestamp", () => {
      const msg = {
        role: "assistant" as const,
        content: "Hi there",
        timestamp: "2026-03-27T00:00:00Z",
      };
      expect(agentMessageSchema.parse(msg)).toEqual(msg);
    });

    it("should validate all roles", () => {
      for (const role of ["system", "user", "assistant", "tool"]) {
        expect(agentMessageSchema.parse({ role, content: "test" })).toEqual({
          role,
          content: "test",
        });
      }
    });

    it("should accept empty content string", () => {
      const msg = { role: "system", content: "" };
      expect(agentMessageSchema.parse(msg)).toEqual(msg);
    });

    it("should accept optional timestamp as undefined", () => {
      const result = agentMessageSchema.parse({
        role: "user",
        content: "test",
      });
      expect(result.timestamp).toBeUndefined();
    });

    it("should reject invalid role", () => {
      expect(() =>
        agentMessageSchema.parse({ role: "invalid", content: "test" }),
      ).toThrow();
    });

    it("should reject invalid timestamp format", () => {
      expect(() =>
        agentMessageSchema.parse({
          role: "user",
          content: "test",
          timestamp: "not-a-date",
        }),
      ).toThrow();
    });

    it("should reject missing content", () => {
      expect(() => agentMessageSchema.parse({ role: "user" })).toThrow();
    });

    it("should reject missing role", () => {
      expect(() => agentMessageSchema.parse({ content: "test" })).toThrow();
    });
  });
});
