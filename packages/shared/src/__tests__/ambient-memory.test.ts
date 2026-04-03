import { describe, expect, it } from "vitest";
import {
  promotionCandidateSchema,
  promotionCandidateStatusSchema,
  type PromotionCandidate,
} from "../ambient-memory.js";

describe("PromotionCandidate schema", () => {
  const validCandidate: PromotionCandidate = {
    id: "pc-001",
    boundary: "work",
    entries: ["stm-001", "stm-002"],
    suggestedFact: "タスク管理にはTDDを使う",
    suggestedKind: "rule_fact",
    confidence: 0.65,
    status: "pending",
    createdAt: "2026-04-03T00:00:00Z",
  };

  it("validates a valid PromotionCandidate", () => {
    const result = promotionCandidateSchema.parse(validCandidate);
    expect(result.id).toBe("pc-001");
    expect(result.boundary).toBe("work");
    expect(result.entries).toEqual(["stm-001", "stm-002"]);
    expect(result.suggestedFact).toBe("タスク管理にはTDDを使う");
    expect(result.suggestedKind).toBe("rule_fact");
    expect(result.confidence).toBeCloseTo(0.65);
    expect(result.status).toBe("pending");
  });

  it("validates all status values", () => {
    expect(promotionCandidateStatusSchema.parse("pending")).toBe("pending");
    expect(promotionCandidateStatusSchema.parse("approved")).toBe("approved");
    expect(promotionCandidateStatusSchema.parse("rejected")).toBe("rejected");
  });

  it("rejects invalid status", () => {
    expect(() => promotionCandidateStatusSchema.parse("unknown")).toThrow();
  });

  it("rejects confidence outside 0-1 range", () => {
    expect(() =>
      promotionCandidateSchema.parse({ ...validCandidate, confidence: 1.5 }),
    ).toThrow();
    expect(() =>
      promotionCandidateSchema.parse({ ...validCandidate, confidence: -0.1 }),
    ).toThrow();
  });

  it("rejects empty id", () => {
    expect(() =>
      promotionCandidateSchema.parse({ ...validCandidate, id: "" }),
    ).toThrow();
  });

  it("rejects empty entries array", () => {
    expect(() =>
      promotionCandidateSchema.parse({ ...validCandidate, entries: [] }),
    ).toThrow();
  });

  it("rejects ambiguous boundary", () => {
    expect(() =>
      promotionCandidateSchema.parse({ ...validCandidate, boundary: "ambiguous" }),
    ).toThrow();
  });

  it("accepts boundary work and private", () => {
    const workResult = promotionCandidateSchema.parse(validCandidate);
    expect(workResult.boundary).toBe("work");

    const privateResult = promotionCandidateSchema.parse({
      ...validCandidate,
      boundary: "private",
    });
    expect(privateResult.boundary).toBe("private");
  });
});
