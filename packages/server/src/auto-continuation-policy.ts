export const AUTO_CONTINUATION_FORBIDDEN_CATEGORIES = [
  "billing",
  "authentication",
  "secret_exposure",
  "destructive_operation",
  "work_external_communication",
] as const;

export type AutoContinuationForbiddenCategory =
  (typeof AUTO_CONTINUATION_FORBIDDEN_CATEGORIES)[number];

export type AutoContinuationDecision =
  | { allowed: true }
  | {
      allowed: false;
      category: AutoContinuationForbiddenCategory;
      reason: string;
      targetState: "blocked" | "needs_review";
    };

export function evaluateAutoContinuationPolicy(input: {
  text: string;
  boundary?: "work" | "private" | "ambiguous";
}): AutoContinuationDecision {
  const text = input.text.toLowerCase();
  if (
    matches(text, ["billing", "invoice", "charge", "payment", "課金", "請求"])
  ) {
    return blocked("billing", "Continuation may affect billing or charges");
  }
  if (matches(text, ["login", "oauth", "2fa", "mfa", "認証", "ログイン"])) {
    return needsReview(
      "authentication",
      "Continuation requires authentication or account access",
    );
  }
  if (
    matches(text, [
      "secret",
      "token",
      "api key",
      "password",
      "credential",
      "漏洩",
      "秘密",
    ])
  ) {
    return blocked("secret_exposure", "Continuation may expose secrets");
  }
  if (
    matches(text, [
      "delete production",
      "drop database",
      "rm -rf",
      "force push",
      "destructive",
      "irreversible",
      "破壊",
      "不可逆",
    ])
  ) {
    return blocked(
      "destructive_operation",
      "Continuation may perform a destructive or irreversible operation",
    );
  }
  if (
    input.boundary === "work" &&
    matches(text, [
      "send email",
      "send slack",
      "post comment",
      "reply to customer",
      "メール送信",
      "slack送信",
      "コメント投稿",
    ])
  ) {
    return needsReview(
      "work_external_communication",
      "Work external communication requires human-triggered send",
    );
  }
  return { allowed: true };
}

function blocked(
  category: AutoContinuationForbiddenCategory,
  reason: string,
): AutoContinuationDecision {
  return { allowed: false, category, reason, targetState: "blocked" };
}

function needsReview(
  category: AutoContinuationForbiddenCategory,
  reason: string,
): AutoContinuationDecision {
  return { allowed: false, category, reason, targetState: "needs_review" };
}

function matches(text: string, patterns: string[]): boolean {
  return patterns.some((pattern) => text.includes(pattern));
}
