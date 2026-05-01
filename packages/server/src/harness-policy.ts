import type { AmbientTask } from "@airlock/shared";

export type HarnessPolicyDecision =
  | {
      applies: false;
      autoMergeAllowed: true;
      requiresReviewBeforeTerminal: false;
      requiresAdditionalConfirmation: false;
      applyRuntimeChangesAfterRestart: false;
      reasons: [];
    }
  | {
      applies: true;
      autoMergeAllowed: false;
      requiresReviewBeforeTerminal: true;
      requiresAdditionalConfirmation: boolean;
      applyRuntimeChangesAfterRestart: boolean;
      reasons: string[];
    };

const DESTRUCTIVE_PATTERNS = [
  "delete",
  "drop database",
  "rm -rf",
  "force push",
  "destructive",
  "irreversible",
  "削除",
  "破壊",
  "不可逆",
];

const SELF_MODIFYING_PATTERNS = [
  "airlock",
  "executor",
  "orchestrator",
  "policy",
  "secret",
  "auth",
  "credential",
  "systemd",
  "airlock.service",
  "起動",
  "停止",
  "認証",
];

const RUNTIME_CHANGE_PATTERNS = [
  "startup",
  "restart",
  "shutdown",
  "systemd",
  "airlock.service",
  "executor",
  "orchestrator",
  "起動",
  "停止",
  "再起動",
];

export function evaluateHarnessPolicy(
  task: AmbientTask,
): HarnessPolicyDecision {
  if (task.kind !== "harness") {
    return {
      applies: false,
      applyRuntimeChangesAfterRestart: false,
      autoMergeAllowed: true,
      reasons: [],
      requiresAdditionalConfirmation: false,
      requiresReviewBeforeTerminal: false,
    };
  }

  const text = taskPolicyText(task);
  const reasons = [
    "Harness tasks must wait for human review before terminal success",
    "Harness tasks must not auto-merge",
  ];
  const destructive = matchesAny(text, DESTRUCTIVE_PATTERNS);
  const selfModifying = matchesAny(text, SELF_MODIFYING_PATTERNS);
  const runtimeChange = matchesAny(text, RUNTIME_CHANGE_PATTERNS);

  if (destructive) {
    reasons.push("Destructive or irreversible change requires confirmation");
  }
  if (selfModifying) {
    reasons.push("Self-modifying Airlock change requires confirmation");
  }
  if (runtimeChange) {
    reasons.push("Runtime-affecting Airlock change applies after next startup");
  }

  return {
    applies: true,
    applyRuntimeChangesAfterRestart: runtimeChange,
    autoMergeAllowed: false,
    reasons,
    requiresAdditionalConfirmation: destructive || selfModifying,
    requiresReviewBeforeTerminal: true,
  };
}

export function applyHarnessDispatchPolicy(task: AmbientTask): AmbientTask {
  const decision = evaluateHarnessPolicy(task);
  if (!decision.applies) return task;

  return {
    ...task,
    state: {
      ...task.state,
      approvalStatus: "needs_review",
    },
  };
}

export function assertHarnessAutoMergeAllowed(task: AmbientTask): void {
  const decision = evaluateHarnessPolicy(task);
  if (decision.applies && !decision.autoMergeAllowed) {
    throw new Error("Harness tasks must not auto-merge");
  }
}

function taskPolicyText(task: AmbientTask): string {
  return [
    task.original.text,
    task.original.title ?? "",
    task.enrichment.summary ?? "",
    task.enrichment.goal ?? "",
    task.enrichment.researchMemo ?? "",
    ...task.enrichment.nextActions,
    ...task.evidence.flatMap((entry) => [
      entry.excerpt ?? "",
      entry.rationale,
      entry.sourceRef,
    ]),
  ]
    .join(" ")
    .toLowerCase();
}

function matchesAny(text: string, patterns: readonly string[]): boolean {
  return patterns.some((pattern) => text.includes(pattern));
}
