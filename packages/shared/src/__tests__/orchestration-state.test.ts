import { describe, expect, it } from "vitest";
import {
  CLAIM_STATES,
  aggregateTotalsSchema,
  claimStateSchema,
  rateLimitSnapshotSchema,
} from "../orchestration-state.js";

describe("Orchestration state schemas", () => {
  describe("claimStateSchema", () => {
    it("should accept all 5 claim states", () => {
      const states = [
        "unclaimed",
        "claimed",
        "running",
        "retry_queued",
        "released",
      ];
      for (const state of states) {
        expect(claimStateSchema.parse(state)).toBe(state);
      }
    });

    it("should reject invalid state", () => {
      expect(() => claimStateSchema.parse("invalid_state")).toThrow();
    });

    it("should reject empty string", () => {
      expect(() => claimStateSchema.parse("")).toThrow();
    });

    it("should reject non-string value", () => {
      expect(() => claimStateSchema.parse(42)).toThrow();
    });
  });

  describe("CLAIM_STATES", () => {
    it("should contain exactly 5 states", () => {
      expect(CLAIM_STATES).toHaveLength(5);
    });

    it("should include all expected states", () => {
      expect(CLAIM_STATES).toContain("unclaimed");
      expect(CLAIM_STATES).toContain("claimed");
      expect(CLAIM_STATES).toContain("running");
      expect(CLAIM_STATES).toContain("retry_queued");
      expect(CLAIM_STATES).toContain("released");
    });
  });

  describe("aggregateTotalsSchema", () => {
    it("should validate zero totals", () => {
      const totals = {
        inputTokens: 0,
        outputTokens: 0,
        totalTokens: 0,
        secondsRunning: 0,
      };
      expect(aggregateTotalsSchema.parse(totals)).toEqual(totals);
    });

    it("should validate positive totals", () => {
      const totals = {
        inputTokens: 1000,
        outputTokens: 500,
        totalTokens: 1500,
        secondsRunning: 120.5,
      };
      expect(aggregateTotalsSchema.parse(totals)).toEqual(totals);
    });

    it("should reject negative inputTokens", () => {
      expect(() =>
        aggregateTotalsSchema.parse({
          inputTokens: -1,
          outputTokens: 0,
          totalTokens: 0,
          secondsRunning: 0,
        }),
      ).toThrow();
    });

    it("should reject negative outputTokens", () => {
      expect(() =>
        aggregateTotalsSchema.parse({
          inputTokens: 0,
          outputTokens: -1,
          totalTokens: 0,
          secondsRunning: 0,
        }),
      ).toThrow();
    });

    it("should reject negative totalTokens", () => {
      expect(() =>
        aggregateTotalsSchema.parse({
          inputTokens: 0,
          outputTokens: 0,
          totalTokens: -1,
          secondsRunning: 0,
        }),
      ).toThrow();
    });

    it("should reject negative secondsRunning", () => {
      expect(() =>
        aggregateTotalsSchema.parse({
          inputTokens: 0,
          outputTokens: 0,
          totalTokens: 0,
          secondsRunning: -1,
        }),
      ).toThrow();
    });

    it("should reject missing fields", () => {
      expect(() => aggregateTotalsSchema.parse({})).toThrow();
    });
  });

  describe("rateLimitSnapshotSchema", () => {
    it("should validate with all null fields", () => {
      const snapshot = {
        requestsRemaining: null,
        tokensRemaining: null,
        resetAt: null,
      };
      expect(rateLimitSnapshotSchema.parse(snapshot)).toEqual(snapshot);
    });

    it("should validate with populated fields", () => {
      const snapshot = {
        requestsRemaining: 100,
        tokensRemaining: 50000,
        resetAt: "2026-03-29T12:00:00Z",
      };
      expect(rateLimitSnapshotSchema.parse(snapshot)).toEqual(snapshot);
    });

    it("should validate with mixed null and populated fields", () => {
      const snapshot = {
        requestsRemaining: 100,
        tokensRemaining: null,
        resetAt: null,
      };
      expect(rateLimitSnapshotSchema.parse(snapshot)).toEqual(snapshot);
    });

    it("should reject invalid resetAt datetime", () => {
      expect(() =>
        rateLimitSnapshotSchema.parse({
          requestsRemaining: null,
          tokensRemaining: null,
          resetAt: "not-a-datetime",
        }),
      ).toThrow();
    });

    it("should reject non-integer requestsRemaining", () => {
      expect(() =>
        rateLimitSnapshotSchema.parse({
          requestsRemaining: 1.5,
          tokensRemaining: null,
          resetAt: null,
        }),
      ).toThrow();
    });

    it("should reject non-integer tokensRemaining", () => {
      expect(() =>
        rateLimitSnapshotSchema.parse({
          requestsRemaining: null,
          tokensRemaining: 1.5,
          resetAt: null,
        }),
      ).toThrow();
    });

    it("should reject missing fields", () => {
      expect(() => rateLimitSnapshotSchema.parse({})).toThrow();
    });
  });
});
