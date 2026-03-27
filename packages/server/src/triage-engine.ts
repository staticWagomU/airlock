import type { InboxEntry, TriageResult } from "@symphony/shared";

// TODO: Replace with LLM API call for intelligent triage

/**
 * Analyzes inbox entries and suggests AI vs human classification.
 * Currently uses rule-based heuristics; will be replaced with LLM in the future.
 */
export class TriageEngine {
  /**
   * Analyze an inbox entry and return a triage suggestion.
   */
  async analyze(entry: InboxEntry): Promise<TriageResult> {
    // Empty description: human review needed
    if (!entry.description || entry.description.trim() === "") {
      return {
        entry,
        suggestion: "human",
        confidence: "low",
        reason: "Empty description, human review recommended",
      };
    }

    // Explicit @ai tag
    if (entry.mode === "ai") {
      return {
        entry,
        suggestion: "ai",
        confidence: "high",
        reason: "Explicit @ai tag",
      };
    }

    // Explicit @human tag
    if (entry.mode === "human") {
      return {
        entry,
        suggestion: "human",
        confidence: "high",
        reason: "Explicit @human tag",
      };
    }

    // Has a specific repo target
    if (entry.repo) {
      return {
        entry,
        suggestion: "ai",
        confidence: "medium",
        reason: "Has specific repo target",
      };
    }

    // Default: unclear task
    return {
      entry,
      suggestion: "human",
      confidence: "low",
      reason: "Unclear task, human review recommended",
    };
  }
}
