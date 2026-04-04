import { describe, expect, it } from "vitest";
import {
  type UsageProviderId,
  usageProviderIdSchema,
  type UsageWindow,
  usageWindowSchema,
  type ProviderUsageSnapshot,
  providerUsageSnapshotSchema,
  type UsageSummary,
  usageSummarySchema,
} from "../llm-usage.js";

describe("LLM Usage Types", () => {
  describe("usageProviderIdSchema", () => {
    it("should accept 'openai'", () => {
      expect(usageProviderIdSchema.parse("openai")).toBe("openai");
    });

    it("should accept 'openai-codex'", () => {
      expect(usageProviderIdSchema.parse("openai-codex")).toBe("openai-codex");
    });

    it("should accept 'anthropic'", () => {
      expect(usageProviderIdSchema.parse("anthropic")).toBe("anthropic");
    });

    it("should reject invalid provider id", () => {
      expect(() => usageProviderIdSchema.parse("google")).toThrow();
    });

    it("should reject empty string", () => {
      expect(() => usageProviderIdSchema.parse("")).toThrow();
    });
  });

  describe("usageWindowSchema", () => {
    it("should accept minimal input (label + usedPercent)", () => {
      const result = usageWindowSchema.parse({ label: "3h", usedPercent: 50 });
      expect(result).toEqual({ label: "3h", usedPercent: 50 });
    });

    it("should accept full input with resetAt", () => {
      const now = Date.now();
      const full = { label: "24h", usedPercent: 75.5, resetAt: now };
      const result = usageWindowSchema.parse(full);
      expect(result).toEqual(full);
    });

    it("should accept usedPercent of 0 (minimum boundary)", () => {
      const result = usageWindowSchema.parse({ label: "Week", usedPercent: 0 });
      expect(result.usedPercent).toBe(0);
    });

    it("should accept usedPercent of 100 (maximum boundary)", () => {
      const result = usageWindowSchema.parse({ label: "Week", usedPercent: 100 });
      expect(result.usedPercent).toBe(100);
    });

    it("should reject usedPercent below 0", () => {
      expect(() =>
        usageWindowSchema.parse({ label: "3h", usedPercent: -1 }),
      ).toThrow();
    });

    it("should reject usedPercent above 100", () => {
      expect(() =>
        usageWindowSchema.parse({ label: "3h", usedPercent: 101 }),
      ).toThrow();
    });

    it("should reject missing label", () => {
      expect(() =>
        usageWindowSchema.parse({ usedPercent: 50 }),
      ).toThrow();
    });

    it("should reject missing usedPercent", () => {
      expect(() =>
        usageWindowSchema.parse({ label: "3h" }),
      ).toThrow();
    });

    it("should leave resetAt as undefined when not provided", () => {
      const result = usageWindowSchema.parse({ label: "3h", usedPercent: 50 });
      expect(result.resetAt).toBeUndefined();
    });

    it("should accept decimal usedPercent values", () => {
      const result = usageWindowSchema.parse({ label: "3h", usedPercent: 33.33 });
      expect(result.usedPercent).toBe(33.33);
    });
  });

  describe("providerUsageSnapshotSchema", () => {
    const validSnapshot: ProviderUsageSnapshot = {
      provider: "openai",
      displayName: "OpenAI",
      windows: [
        { label: "3h", usedPercent: 45 },
        { label: "24h", usedPercent: 60, resetAt: 1712200000000 },
      ],
    };

    it("should accept a valid snapshot with windows", () => {
      const result = providerUsageSnapshotSchema.parse(validSnapshot);
      expect(result).toEqual(validSnapshot);
    });

    it("should accept snapshot with optional plan", () => {
      const withPlan = { ...validSnapshot, plan: "Pro" };
      const result = providerUsageSnapshotSchema.parse(withPlan);
      expect(result.plan).toBe("Pro");
    });

    it("should accept snapshot with optional error", () => {
      const withError = {
        provider: "anthropic" as const,
        displayName: "Anthropic",
        windows: [],
        error: "API key expired",
      };
      const result = providerUsageSnapshotSchema.parse(withError);
      expect(result.error).toBe("API key expired");
    });

    it("should accept snapshot with empty windows array", () => {
      const empty = {
        provider: "openai-codex" as const,
        displayName: "OpenAI Codex",
        windows: [],
      };
      expect(() => providerUsageSnapshotSchema.parse(empty)).not.toThrow();
    });

    it("should leave optional fields as undefined when not provided", () => {
      const result = providerUsageSnapshotSchema.parse(validSnapshot);
      expect(result.plan).toBeUndefined();
      expect(result.error).toBeUndefined();
    });

    it("should reject missing required fields", () => {
      expect(() => providerUsageSnapshotSchema.parse({})).toThrow();
      expect(() =>
        providerUsageSnapshotSchema.parse({ provider: "openai" }),
      ).toThrow();
    });

    it("should reject invalid provider id", () => {
      expect(() =>
        providerUsageSnapshotSchema.parse({
          ...validSnapshot,
          provider: "google",
        }),
      ).toThrow();
    });

    it("should reject invalid window in windows array", () => {
      expect(() =>
        providerUsageSnapshotSchema.parse({
          ...validSnapshot,
          windows: [{ label: "3h", usedPercent: 150 }],
        }),
      ).toThrow();
    });
  });

  describe("usageSummarySchema", () => {
    const validSummary: UsageSummary = {
      updatedAt: 1712200000000,
      providers: [
        {
          provider: "openai",
          displayName: "OpenAI",
          windows: [{ label: "3h", usedPercent: 45 }],
        },
        {
          provider: "anthropic",
          displayName: "Anthropic",
          windows: [
            { label: "24h", usedPercent: 20 },
            { label: "Week", usedPercent: 10 },
          ],
        },
      ],
    };

    it("should accept a valid summary with multiple providers", () => {
      const result = usageSummarySchema.parse(validSummary);
      expect(result).toEqual(validSummary);
      expect(result.providers).toHaveLength(2);
    });

    it("should accept summary with empty providers array", () => {
      const empty = { updatedAt: Date.now(), providers: [] };
      expect(() => usageSummarySchema.parse(empty)).not.toThrow();
    });

    it("should reject missing updatedAt", () => {
      expect(() =>
        usageSummarySchema.parse({ providers: [] }),
      ).toThrow();
    });

    it("should reject missing providers", () => {
      expect(() =>
        usageSummarySchema.parse({ updatedAt: Date.now() }),
      ).toThrow();
    });

    it("should reject non-number updatedAt", () => {
      expect(() =>
        usageSummarySchema.parse({
          updatedAt: "2026-04-04T00:00:00Z",
          providers: [],
        }),
      ).toThrow();
    });

    it("should reject invalid provider in providers array", () => {
      expect(() =>
        usageSummarySchema.parse({
          updatedAt: Date.now(),
          providers: [{ provider: "invalid", displayName: "X", windows: [] }],
        }),
      ).toThrow();
    });
  });
});
