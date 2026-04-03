import { describe, expect, it } from "vitest";
import {
  executionArtifactsSchema,
  type ExecutionArtifacts,
} from "../executor-result.js";

describe("ExecutionArtifacts schema", () => {
  it("validates a full artifacts object", () => {
    const artifacts: ExecutionArtifacts = {
      patchRef: "abc123def456",
      verificationResults: [
        { name: "unit-tests", status: "passed", details: "42 tests passed" },
        { name: "lint", status: "failed", details: "2 errors found" },
      ],
      followUps: ["Fix lint errors", "Add integration tests"],
      escalationReason: "Lint failures need human review",
    };

    const result = executionArtifactsSchema.safeParse(artifacts);
    expect(result.success).toBe(true);
    if (result.success) {
      expect(result.data).toEqual(artifacts);
    }
  });

  it("validates minimal artifacts (empty arrays, no optionals)", () => {
    const artifacts = {
      verificationResults: [],
      followUps: [],
    };

    const result = executionArtifactsSchema.safeParse(artifacts);
    expect(result.success).toBe(true);
    if (result.success) {
      expect(result.data.patchRef).toBeUndefined();
      expect(result.data.verificationResults).toEqual([]);
      expect(result.data.followUps).toEqual([]);
      expect(result.data.escalationReason).toBeUndefined();
    }
  });

  it("applies defaults for verificationResults and followUps", () => {
    const result = executionArtifactsSchema.safeParse({});
    expect(result.success).toBe(true);
    if (result.success) {
      expect(result.data.verificationResults).toEqual([]);
      expect(result.data.followUps).toEqual([]);
    }
  });

  it("rejects invalid verificationResults entries", () => {
    const result = executionArtifactsSchema.safeParse({
      verificationResults: [{ name: "", status: "invalid_status" }],
      followUps: [],
    });
    expect(result.success).toBe(false);
  });
});
