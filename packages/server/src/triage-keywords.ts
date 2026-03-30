// ── Keyword dictionaries for MockLLMTriageClient ──────────────────────

/** Keywords that strongly indicate an AI-automatable task. */
export const AI_STRONG_KEYWORDS = [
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
export const AI_WEAK_KEYWORDS = [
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
export const HUMAN_STRONG_KEYWORDS = [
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
export const HUMAN_WEAK_KEYWORDS = [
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
export function countKeywordMatches(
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
