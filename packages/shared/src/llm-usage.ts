import { z } from "zod";

// Usage プロバイダ ID
export const usageProviderIdSchema = z.enum([
  "openai",
  "openai-codex",
  "anthropic",
]);
export type UsageProviderId = z.infer<typeof usageProviderIdSchema>;

// Usage ウィンドウ（レート制限の1区間）
export const usageWindowSchema = z.object({
  label: z.string(),
  usedPercent: z.number().min(0).max(100),
  resetAt: z.number().optional(),
});
export type UsageWindow = z.infer<typeof usageWindowSchema>;

// プロバイダの Usage スナップショット
export const providerUsageSnapshotSchema = z.object({
  provider: usageProviderIdSchema,
  displayName: z.string(),
  windows: z.array(usageWindowSchema),
  plan: z.string().optional(),
  error: z.string().optional(),
});
export type ProviderUsageSnapshot = z.infer<typeof providerUsageSnapshotSchema>;

// Usage サマリー（全プロバイダ）
export const usageSummarySchema = z.object({
  updatedAt: z.number(),
  providers: z.array(providerUsageSnapshotSchema),
});
export type UsageSummary = z.infer<typeof usageSummarySchema>;
