/**
 * LLM-based triage client interface and implementations.
 * Provides intelligent task classification beyond simple rule-based heuristics.
 */

/**
 * Result shape returned by LLM triage analysis.
 */
export interface LLMTriageResponse {
  suggestion: "ai" | "human";
  confidence: "high" | "medium" | "low";
  reason: string;
}

/**
 * Context passed alongside the description for richer analysis.
 */
export interface LLMTriageContext {
  repo?: string;
  host?: string;
}

/**
 * Interface for LLM-based triage analysis.
 * Implementations range from keyword heuristics (mock) to real LLM API calls.
 */
export interface LLMTriageClient {
  analyze(
    description: string,
    context: LLMTriageContext,
  ): Promise<LLMTriageResponse>;
}

// ── Keyword dictionaries for MockLLMTriageClient ──────────────────────

/** Keywords that strongly indicate an AI-automatable task. */
const AI_STRONG_KEYWORDS = [
  "fix bug",
  "fix typo",
  "add test",
  "add tests",
  "write test",
  "write tests",
  "unit test",
  "refactor",
  "rename",
  "extract function",
  "extract method",
  "lint",
  "format",
  "formatting",
  "type error",
  "typescript error",
  "compile error",
  "update dependency",
  "update dependencies",
  "bump version",
  "remove dead code",
  "remove unused",
  "migrate",
  "convert",
  "replace deprecated",
] as const;

/** Keywords that weakly suggest AI suitability (need additional signals). */
const AI_WEAK_KEYWORDS = [
  "implement",
  "add feature",
  "create",
  "build",
  "generate",
  "automate",
  "scaffold",
  "setup",
  "configure",
  "optimize",
  "performance",
  "improve",
  "cleanup",
  "clean up",
] as const;

/** Keywords that strongly indicate human involvement needed. */
const HUMAN_STRONG_KEYWORDS = [
  "design review",
  "code review",
  "discuss",
  "meeting",
  "brainstorm",
  "decide",
  "choose between",
  "evaluate",
  "investigate",
  "research",
  "interview",
  "user feedback",
  "ux review",
  "product decision",
  "architecture decision",
  "security audit",
  "compliance",
  "legal",
  "approval",
  "sign off",
  "sign-off",
] as const;

/** Keywords that weakly suggest human involvement. */
const HUMAN_WEAK_KEYWORDS = [
  "unclear",
  "maybe",
  "think about",
  "consider",
  "plan",
  "strategy",
  "roadmap",
  "priority",
  "prioritize",
  "scope",
  "estimate",
  "tradeoff",
  "trade-off",
] as const;

/**
 * Count how many keywords from a list appear in the text.
 */
function countKeywordMatches(
  text: string,
  keywords: readonly string[],
): number {
  let count = 0;
  for (const keyword of keywords) {
    if (text.includes(keyword)) {
      count++;
    }
  }
  return count;
}

/**
 * Estimate description complexity based on length and structure.
 * Returns a score from 0 (trivial) to 1 (very complex).
 */
function estimateComplexity(description: string): number {
  const wordCount = description.split(/\s+/).length;
  const hasMultipleSentences = (description.match(/[.!?]\s/g) ?? []).length > 0;
  const hasQuestionMark = description.includes("?");
  const hasConditional =
    /\b(if|when|unless|whether|either|or)\b/i.test(description);
  const hasMultipleSteps =
    /\b(then|after|before|first|next|finally|step)\b/i.test(description);

  let score = 0;

  // Word count contribution (longer = more complex)
  if (wordCount <= 5) score += 0;
  else if (wordCount <= 15) score += 0.15;
  else if (wordCount <= 30) score += 0.3;
  else score += 0.5;

  if (hasMultipleSentences) score += 0.1;
  if (hasQuestionMark) score += 0.15;
  if (hasConditional) score += 0.1;
  if (hasMultipleSteps) score += 0.15;

  return Math.min(score, 1);
}

/**
 * Mock implementation of LLMTriageClient for development.
 * Uses keyword-based heuristics and complexity analysis to simulate
 * what an LLM would decide, providing more nuanced classification
 * than the simple tag-based rules in TriageEngine.
 */
export class MockLLMTriageClient implements LLMTriageClient {
  async analyze(
    description: string,
    context: LLMTriageContext,
  ): Promise<LLMTriageResponse> {
    const lower = description.toLowerCase();

    const aiStrongCount = countKeywordMatches(lower, AI_STRONG_KEYWORDS);
    const aiWeakCount = countKeywordMatches(lower, AI_WEAK_KEYWORDS);
    const humanStrongCount = countKeywordMatches(lower, HUMAN_STRONG_KEYWORDS);
    const humanWeakCount = countKeywordMatches(lower, HUMAN_WEAK_KEYWORDS);

    const complexity = estimateComplexity(description);

    // Weighted score: strong keywords = 3 pts, weak = 1 pt
    const aiScore = aiStrongCount * 3 + aiWeakCount;
    const humanScore = humanStrongCount * 3 + humanWeakCount;

    // Having a specific repo target is a signal the task is concrete/automatable
    const repoBonus = context.repo ? 1 : 0;
    const adjustedAiScore = aiScore + repoBonus;

    // High complexity tips toward human (complex tasks often need judgment)
    const complexityPenalty = complexity > 0.5 ? 1 : 0;
    const adjustedHumanScore = humanScore + complexityPenalty;

    // Decision logic
    if (adjustedAiScore > adjustedHumanScore) {
      const confidence = this.determineConfidence(
        adjustedAiScore,
        adjustedHumanScore,
        aiStrongCount,
      );
      const reasons = this.buildAiReasons(
        aiStrongCount,
        aiWeakCount,
        context.repo,
      );
      return {
        suggestion: "ai",
        confidence,
        reason: `LLM analysis: ${reasons.join("; ")}`,
      };
    }

    if (adjustedHumanScore > adjustedAiScore) {
      const confidence = this.determineConfidence(
        adjustedHumanScore,
        adjustedAiScore,
        humanStrongCount,
      );
      const reasons = this.buildHumanReasons(
        humanStrongCount,
        humanWeakCount,
        complexity,
      );
      return {
        suggestion: "human",
        confidence,
        reason: `LLM analysis: ${reasons.join("; ")}`,
      };
    }

    // Tie-breaking: if scores are equal, use complexity as tiebreaker
    if (complexity > 0.4) {
      return {
        suggestion: "human",
        confidence: "low",
        reason:
          "LLM analysis: ambiguous task with moderate complexity, human review recommended",
      };
    }

    // Default tie: lean toward AI for simple tasks with no strong signals
    return {
      suggestion: "ai",
      confidence: "low",
      reason:
        "LLM analysis: no strong signals detected, defaulting to AI for simple task",
    };
  }

  private determineConfidence(
    winnerScore: number,
    loserScore: number,
    strongCount: number,
  ): "high" | "medium" | "low" {
    const margin = winnerScore - loserScore;
    if (strongCount >= 2 || margin >= 5) return "high";
    if (strongCount >= 1 || margin >= 2) return "medium";
    return "low";
  }

  private buildAiReasons(
    strongCount: number,
    weakCount: number,
    repo?: string,
  ): string[] {
    const reasons: string[] = [];
    if (strongCount > 0) {
      reasons.push(
        `matched ${strongCount} strong AI-automatable keyword(s)`,
      );
    }
    if (weakCount > 0) {
      reasons.push(`matched ${weakCount} supporting AI keyword(s)`);
    }
    if (repo) {
      reasons.push(`has specific repo target (${repo})`);
    }
    if (reasons.length === 0) {
      reasons.push("task appears automatable");
    }
    return reasons;
  }

  private buildHumanReasons(
    strongCount: number,
    weakCount: number,
    complexity: number,
  ): string[] {
    const reasons: string[] = [];
    if (strongCount > 0) {
      reasons.push(
        `matched ${strongCount} strong human-required keyword(s)`,
      );
    }
    if (weakCount > 0) {
      reasons.push(`matched ${weakCount} supporting human keyword(s)`);
    }
    if (complexity > 0.5) {
      reasons.push("high task complexity detected");
    }
    if (reasons.length === 0) {
      reasons.push("task requires human judgment");
    }
    return reasons;
  }
}

/**
 * System prompt for the triage LLM call.
 */
const TRIAGE_SYSTEM_PROMPT = `You are a task triage assistant for a software development orchestrator.
Your job is to classify whether a task should be handled by an AI coding agent or requires human attention.

Respond with a JSON object containing exactly these fields:
- "suggestion": either "ai" or "human"
- "confidence": either "high", "medium", or "low"
- "reason": a brief explanation (1-2 sentences)

Guidelines:
- Tasks involving coding, testing, refactoring, bug fixes, formatting, dependency updates → "ai"
- Tasks involving design decisions, reviews, discussions, meetings, security audits, compliance → "human"
- When uncertain, lean toward "human" with "low" confidence`;

/**
 * OpenAI-based implementation of LLMTriageClient.
 * Uses the OpenAI Chat Completions API with JSON mode to classify tasks.
 */
export class OpenAITriageClient implements LLMTriageClient {
  private readonly apiKey: string;
  private readonly model: string;
  private readonly baseUrl: string;

  constructor(apiKey: string, model = "gpt-4o-mini", baseUrl = "https://api.openai.com") {
    this.apiKey = apiKey;
    this.model = model;
    this.baseUrl = baseUrl;
  }

  async analyze(
    description: string,
    context: LLMTriageContext,
  ): Promise<LLMTriageResponse> {
    const userContent = context.repo
      ? `Task: ${description}\nRepository: ${context.repo}`
      : `Task: ${description}`;

    const response = await fetch(`${this.baseUrl}/v1/chat/completions`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${this.apiKey}`,
      },
      body: JSON.stringify({
        model: this.model,
        response_format: { type: "json_object" },
        messages: [
          { role: "system", content: TRIAGE_SYSTEM_PROMPT },
          { role: "user", content: userContent },
        ],
      }),
    });

    if (!response.ok) {
      throw new Error(
        `OpenAI API error: ${response.status} ${response.statusText}`,
      );
    }

    const data = (await response.json()) as {
      choices: Array<{ message: { content: string } }>;
    };
    const content = data.choices[0]?.message?.content;
    if (!content) {
      throw new Error("OpenAI API returned empty content");
    }

    const parsed: unknown = JSON.parse(content);

    // Validate with zod schema (imported dynamically to avoid circular deps)
    const { openAITriageResponseSchema } = await import(
      "./schemas/openai-triage-response.js"
    );
    const validated = openAITriageResponseSchema.parse(parsed);

    return {
      suggestion: validated.suggestion,
      confidence: validated.confidence,
      reason: validated.reason,
    };
  }
}
