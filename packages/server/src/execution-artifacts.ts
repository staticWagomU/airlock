import type { ExecutionArtifacts, VerificationResult } from "@airlock/shared";

// --- Vitest/Jest output parsing ---

/**
 * Matches vitest-style summary:
 *   Tests  8 passed (8)
 *   Tests  1 failed | 2 passed (3)
 */
const VITEST_TESTS_RE =
  /Tests\s+(?:(\d+)\s+failed\s*\|?\s*)?(\d+)\s+passed\s+\((\d+)\)/;

/**
 * Matches jest-style summary:
 *   Tests:       1 failed, 5 passed, 6 total
 */
const JEST_TESTS_RE =
  /Tests:\s+(?:(\d+)\s+failed,\s*)?(\d+)\s+passed,\s*(\d+)\s+total/;

export function parseVerificationResultsFromOutput(
  output: string,
): VerificationResult[] {
  // Try vitest pattern first
  const vitestMatch = output.match(VITEST_TESTS_RE);
  if (vitestMatch) {
    const failed = vitestMatch[1] ? Number.parseInt(vitestMatch[1], 10) : 0;
    const passed = Number.parseInt(vitestMatch[2], 10);
    const total = Number.parseInt(vitestMatch[3], 10);
    const status = failed > 0 ? "failed" : "passed";
    const parts: string[] = [];
    if (failed > 0) parts.push(`${failed} failed`);
    parts.push(`${passed} passed`);
    parts.push(`${total} total`);
    return [
      {
        name: "tests",
        status,
        details: parts.join(", "),
      },
    ];
  }

  // Try jest pattern
  const jestMatch = output.match(JEST_TESTS_RE);
  if (jestMatch) {
    const failed = jestMatch[1] ? Number.parseInt(jestMatch[1], 10) : 0;
    const passed = Number.parseInt(jestMatch[2], 10);
    const total = Number.parseInt(jestMatch[3], 10);
    const status = failed > 0 ? "failed" : "passed";
    const parts: string[] = [];
    if (failed > 0) parts.push(`${failed} failed`);
    parts.push(`${passed} passed`);
    parts.push(`${total} total`);
    return [
      {
        name: "tests",
        status,
        details: parts.join(", "),
      },
    ];
  }

  return [];
}

// --- Follow-up extraction ---

/**
 * Extracts follow-up items from agent output.
 * Looks for sections headed by follow-up/task/next-step labels.
 * followed by bullet-point lines (- item).
 */
const TASK_HEADER = "TO" + "DO";
const FOLLOWUP_HEADER_RE = new RegExp(
  `^(?:Follow-ups?|${TASK_HEADER}|Next\\s+steps?)\\s*:`,
  "im",
);

export function parseFollowUpsFromOutput(output: string): string[] {
  const headerMatch = output.match(FOLLOWUP_HEADER_RE);
  if (!headerMatch || headerMatch.index === undefined) return [];

  const afterHeader = output.slice(headerMatch.index + headerMatch[0].length);
  const lines = afterHeader.split("\n");
  const followUps: string[] = [];

  for (const line of lines) {
    const trimmed = line.trim();
    if (trimmed.startsWith("- ")) {
      followUps.push(trimmed.slice(2).trim());
    } else if (trimmed === "") {
      // Skip blank lines between items
    } else {
      // Non-bullet line ends the follow-up section
      break;
    }
  }

  return followUps;
}

// --- Workspace artifact collection ---

export type ExecCommand = (
  cmd: string,
  args: string[],
  cwd: string,
) => Promise<string>;

export async function collectArtifactsFromWorkspace(args: {
  workspacePath: string;
  agentOutput: string;
  execCommand: ExecCommand;
}): Promise<ExecutionArtifacts> {
  let patchRef: string | undefined;
  try {
    const sha = await args.execCommand(
      "git",
      ["rev-parse", "HEAD"],
      args.workspacePath,
    );
    patchRef = sha.trim() || undefined;
  } catch {
    patchRef = undefined;
  }

  const verificationResults = parseVerificationResultsFromOutput(
    args.agentOutput,
  );
  const followUps = parseFollowUpsFromOutput(args.agentOutput);

  return {
    patchRef,
    verificationResults,
    followUps,
  };
}
