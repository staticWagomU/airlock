import type { LLMAuthMode } from "@airlock/shared";

/** Re-export shared canonical type for convenience. */
export type { LLMAuthMode } from "@airlock/shared";

/** Resolved credential for an LLM provider. */
export type LLMCredential = {
  apiKey?: string;
  oauthToken?: string;
  accountId?: string;
  mode: LLMAuthMode;
  /** Where the credential was resolved from, e.g. "env:AIRLOCK_OPENAI_API_KEY". */
  source: string;
};

/** Interface for resolving LLM credentials by provider ID. */
export interface LLMCredentialStore {
  resolve(providerId: string): LLMCredential | undefined;
}
