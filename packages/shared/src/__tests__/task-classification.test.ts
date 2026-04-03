import { describe, expect, it } from "vitest";
import {
  taskClassificationSchema,
  type TaskClassification,
} from "../task-classification.js";

describe("TaskClassification", () => {
  const validClassification: TaskClassification = {
    boundary: "work",
    boundaryConfidence: "high",
    executionMode: "ai",
    modeConfidence: "medium",
    classifiedAt: "2026-04-01T00:00:00Z",
  };

  describe("taskClassificationSchema", () => {
    it("should validate a complete valid classification", () => {
      const result = taskClassificationSchema.parse(validClassification);
      expect(result).toEqual(validClassification);
    });

    it("should accept all boundary values", () => {
      for (const boundary of ["work", "private", "ambiguous"] as const) {
        expect(() =>
          taskClassificationSchema.parse({ ...validClassification, boundary }),
        ).not.toThrow();
      }
    });

    it("should accept all confidence levels for boundaryConfidence", () => {
      for (const level of ["high", "medium", "low"] as const) {
        expect(() =>
          taskClassificationSchema.parse({
            ...validClassification,
            boundaryConfidence: level,
          }),
        ).not.toThrow();
      }
    });

    it("should accept 'ai' and 'human' for executionMode", () => {
      expect(() =>
        taskClassificationSchema.parse({
          ...validClassification,
          executionMode: "ai",
        }),
      ).not.toThrow();
      expect(() =>
        taskClassificationSchema.parse({
          ...validClassification,
          executionMode: "human",
        }),
      ).not.toThrow();
    });

    it("should accept all confidence levels for modeConfidence", () => {
      for (const level of ["high", "medium", "low"] as const) {
        expect(() =>
          taskClassificationSchema.parse({
            ...validClassification,
            modeConfidence: level,
          }),
        ).not.toThrow();
      }
    });

    it("should reject invalid boundary", () => {
      expect(() =>
        taskClassificationSchema.parse({
          ...validClassification,
          boundary: "invalid",
        }),
      ).toThrow();
    });

    it("should reject invalid executionMode", () => {
      expect(() =>
        taskClassificationSchema.parse({
          ...validClassification,
          executionMode: "auto",
        }),
      ).toThrow();
    });

    it("should reject invalid boundaryConfidence", () => {
      expect(() =>
        taskClassificationSchema.parse({
          ...validClassification,
          boundaryConfidence: "very_high",
        }),
      ).toThrow();
    });

    it("should reject invalid classifiedAt datetime", () => {
      expect(() =>
        taskClassificationSchema.parse({
          ...validClassification,
          classifiedAt: "not-a-date",
        }),
      ).toThrow();
    });

    it("should reject missing required fields", () => {
      expect(() => taskClassificationSchema.parse({})).toThrow();
      expect(() =>
        taskClassificationSchema.parse({ boundary: "work" }),
      ).toThrow();
    });

    it("should integrate boundary (where) and executionMode (how)", () => {
      const classification = taskClassificationSchema.parse({
        boundary: "private",
        boundaryConfidence: "low",
        executionMode: "human",
        modeConfidence: "high",
        classifiedAt: "2026-04-01T12:00:00Z",
      });
      expect(classification.boundary).toBe("private");
      expect(classification.executionMode).toBe("human");
    });
  });
});
