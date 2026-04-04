import type { LLMCredential, LLMCredentialStore } from "./types.js";

/**
 * Environment variable name list per provider.
 * Checked in order; the first non-empty value wins.
 */
const ENV_KEY_MAP: Record<string, string[]> = {
  openai: [
    "SYMPHONY_OPENAI_API_KEY",
    "SYMPHONY_CODEX_API_KEY",
    "SYMPHONY_TRIAGE_API_KEY",
  ],
  anthropic: ["SYMPHONY_ANTHROPIC_API_KEY"],
};

/**
 * OAuth-specific environment variable mapping.
 */
const ENV_OAUTH_MAP: Record<string, { token: string; accountId?: string }> = {
  "openai-codex": {
    token: "SYMPHONY_CHATGPT_OAUTH_TOKEN",
    accountId: "SYMPHONY_CHATGPT_ACCOUNT_ID",
  },
  anthropic: {
    token: "SYMPHONY_ANTHROPIC_OAUTH_TOKEN",
  },
};

/**
 * Resolves LLM credentials from environment variables.
 *
 * Accepts an optional env record for testability; defaults to process.env.
 */
export class EnvCredentialResolver implements LLMCredentialStore {
  private readonly env: Record<string, string | undefined>;

  constructor(env?: Record<string, string | undefined>) {
    this.env = env ?? process.env;
  }

  resolve(providerId: string): LLMCredential | undefined {
    // Try OAuth map first
    const oauthSpec = ENV_OAUTH_MAP[providerId];
    if (oauthSpec) {
      const oauthCred = this.resolveOAuth(oauthSpec);
      if (oauthCred) return oauthCred;
    }

    // Fallback to API-key map
    const envKeys = ENV_KEY_MAP[providerId];
    if (!envKeys) {
      return undefined;
    }

    return this.resolveApiKey(envKeys);
  }

  private resolveApiKey(envKeys: string[]): LLMCredential | undefined {
    for (const key of envKeys) {
      const value = this.env[key];
      if (value) {
        return {
          apiKey: value,
          mode: "api-key",
          source: `env:${key}`,
        };
      }
    }
    return undefined;
  }

  private resolveOAuth(spec: {
    token: string;
    accountId?: string;
  }): LLMCredential | undefined {
    const token = this.env[spec.token];
    if (!token) {
      return undefined;
    }

    const cred: LLMCredential = {
      oauthToken: token,
      mode: "oauth",
      source: `env:${spec.token}`,
    };

    if (spec.accountId) {
      const accountId = this.env[spec.accountId];
      if (accountId) {
        cred.accountId = accountId;
      }
    }

    return cred;
  }
}
