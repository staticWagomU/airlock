import { describe, expect, it } from "vitest";
import {
  AUTO_CONTINUATION_FORBIDDEN_CATEGORIES,
  evaluateAutoContinuationPolicy,
} from "../auto-continuation-policy.js";

describe("evaluateAutoContinuationPolicy", () => {
  it.each([
    ["billing", "invoice charge failed"],
    ["authentication", "OAuth login needs 2FA"],
    ["secret_exposure", "token was printed in logs"],
    ["destructive_operation", "please run rm -rf on production"],
  ] as const)("blocks or reviews %s continuation", (category, text) => {
    expect(evaluateAutoContinuationPolicy({ text })).toMatchObject({
      allowed: false,
      category,
    });
  });

  it("requires review for work external communication sends", () => {
    expect(
      evaluateAutoContinuationPolicy({
        boundary: "work",
        text: "post comment to the customer issue",
      }),
    ).toMatchObject({
      allowed: false,
      category: "work_external_communication",
      targetState: "needs_review",
    });
  });

  it("allows ordinary implementation continuation", () => {
    expect(
      evaluateAutoContinuationPolicy({
        boundary: "work",
        text: "continue implementation and run tests",
      }),
    ).toEqual({ allowed: true });
  });

  it("defines all required forbidden categories", () => {
    expect(AUTO_CONTINUATION_FORBIDDEN_CATEGORIES).toEqual([
      "billing",
      "authentication",
      "secret_exposure",
      "destructive_operation",
      "work_external_communication",
    ]);
  });
});
