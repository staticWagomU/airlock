import type { InboxEntry, TriageResult } from "@symphony/shared";
import type { LLMTriageClient } from "./llm-triage-client.js";

/**
 * Analyzes inbox entries and suggests AI vs human classification.
 *
 * Supports three layers of analysis (applied in order):
 *   1. Explicit tags (@ai / @human) — always win
 *   2. LLM-based intelligent analysis (if client provided)
 *   3. Rule-based heuristics (fallback)
 *
 * LLM failures are caught and fall back to rule-based logic silently.
 */
export class TriageEngine {
  private readonly llmClient: LLMTriageClient | null;

  constructor(llmClient?: LLMTriageClient) {
    this.llmClient = llmClient ?? null;
  }

  /**
   * Analyze an inbox entry and return a triage suggestion.
   */
  async analyze(entry: InboxEntry): Promise<TriageResult> {
    // ── Layer 0: Safety check ─────────────────────────────────
    // Empty description: always route to human (no point sending to LLM)
    if (!entry.description || entry.description.trim() === "") {
      return {
        entry,
        suggestion: "human",
        confidence: "low",
        reason: "Empty description, human review recommended",
      };
    }

    // ── Layer 1: Explicit tags always win ─────────────────────
    if (entry.mode === "ai") {
      return {
        entry,
        suggestion: "ai",
        confidence: "high",
        reason: "Explicit @ai tag",
      };
    }

    if (entry.mode === "human") {
      return {
        entry,
        suggestion: "human",
        confidence: "high",
        reason: "Explicit @human tag",
      };
    }

    // ── Layer 2: LLM-based intelligent analysis ───────────────
    if (this.llmClient) {
      try {
        const llmResult = await this.llmClient.analyze(entry.description, {
          repo: entry.repo,
          host: entry.host,
        });
        return {
          entry,
          suggestion: llmResult.suggestion,
          confidence: llmResult.confidence,
          reason: llmResult.reason,
        };
      } catch {
        // LLM failure: fall through to rule-based logic
      }
    }

    // ── Layer 3: Rule-based heuristics (fallback) ─────────────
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
