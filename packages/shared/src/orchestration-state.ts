import { z } from "zod";

export const CLAIM_STATES = [
  "unclaimed",
  "claimed",
  "running",
  "retry_queued",
  "released",
] as const;

export const claimStateSchema = z.enum(CLAIM_STATES);
export type ClaimState = z.infer<typeof claimStateSchema>;

export const aggregateTotalsSchema = z.object({
  inputTokens: z.number().nonnegative(),
  outputTokens: z.number().nonnegative(),
  totalTokens: z.number().nonnegative(),
  secondsRunning: z.number().nonnegative(),
});

export type AggregateTotals = z.infer<typeof aggregateTotalsSchema>;

export const rateLimitSnapshotSchema = z.object({
  requestsRemaining: z.number().int().nullable(),
  tokensRemaining: z.number().int().nullable(),
  resetAt: z.string().datetime().nullable(),
});

export type RateLimitSnapshot = z.infer<typeof rateLimitSnapshotSchema>;
