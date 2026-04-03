import { z } from "zod";
import { boundarySchema } from "./boundary.js";
import { connectorKindSchema } from "./connector-capability.js";

export const ambientRoutingConfidenceSchema = z.enum([
  "high",
  "medium",
  "low",
]);
export type AmbientRoutingConfidence = z.infer<
  typeof ambientRoutingConfidenceSchema
>;

export const ambientRoutingInputSchema = z.object({
  rawText: z.string().min(1),
  connector: connectorKindSchema.optional(),
  accountId: z.string().min(1).optional(),
  workspaceId: z.string().min(1).optional(),
  boundaryHint: boundarySchema.optional(),
});
export type AmbientRoutingInput = z.infer<typeof ambientRoutingInputSchema>;

export const ambientRoutingDecisionSchema = z.object({
  boundary: boundarySchema,
  confidence: ambientRoutingConfidenceSchema,
  rationale: z.string().min(1),
  explicit: z.boolean().default(false),
});
export type AmbientRoutingDecision = z.infer<
  typeof ambientRoutingDecisionSchema
>;

const WORK_TAG_RE = /@work\b/i;
const PRIVATE_TAG_RE = /@private\b/i;
const AMBIGUOUS_TAG_RE = /@ambiguous\b/i;

function detectBoundaryFromConnector(connector?: string) {
  if (connector === "line_works") return "work" as const;
  return null;
}

function detectExplicitBoundary(text: string) {
  if (AMBIGUOUS_TAG_RE.test(text)) return "ambiguous" as const;
  if (WORK_TAG_RE.test(text)) return "work" as const;
  if (PRIVATE_TAG_RE.test(text)) return "private" as const;
  return null;
}

function detectBoundaryFromIdentifier(value?: string) {
  if (!value) return null;

  const normalized = value.toLowerCase();
  const mentionsWork = normalized.includes("work");
  const mentionsPrivate =
    normalized.includes("private") || normalized.includes("personal");

  if (mentionsWork && !mentionsPrivate) return "work" as const;
  if (mentionsPrivate && !mentionsWork) return "private" as const;
  return null;
}

export function routeAmbientInput(
  input: AmbientRoutingInput,
): AmbientRoutingDecision {
  const explicitBoundary = detectExplicitBoundary(input.rawText);
  if (explicitBoundary) {
    return {
      boundary: explicitBoundary,
      confidence: "high",
      rationale: `Explicit ${explicitBoundary} boundary tag`,
      explicit: true,
    };
  }

  if (input.boundaryHint) {
    return {
      boundary: input.boundaryHint,
      confidence: "medium",
      rationale: "Caller supplied boundary hint",
      explicit: false,
    };
  }

  const connectorBoundary = detectBoundaryFromConnector(input.connector);
  if (connectorBoundary) {
    return {
      boundary: connectorBoundary,
      confidence: "medium",
      rationale: `Connector ${input.connector} suggests ${connectorBoundary} boundary`,
      explicit: false,
    };
  }

  const accountBoundary = detectBoundaryFromIdentifier(input.accountId);
  if (accountBoundary) {
    return {
      boundary: accountBoundary,
      confidence: "medium",
      rationale: `Account identifier suggests ${accountBoundary} boundary`,
      explicit: false,
    };
  }

  const workspaceBoundary = detectBoundaryFromIdentifier(input.workspaceId);
  if (workspaceBoundary) {
    return {
      boundary: workspaceBoundary,
      confidence: "medium",
      rationale: `Workspace identifier suggests ${workspaceBoundary} boundary`,
      explicit: false,
    };
  }

  return {
    boundary: "ambiguous",
    confidence: "low",
    rationale: "Insufficient boundary signals; routed to ambiguous for safety",
    explicit: false,
  };
}
