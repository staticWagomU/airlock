import { describe, it, expect } from "vitest";
import { EnvCredentialResolver } from "../llm-auth/env-credential-resolver.js";
import {
  CredentialResolver,
  buildDefaultCredentialResolver,
} from "../llm-auth/credential-resolver.js";
import type { LLMCredential, LLMCredentialStore } from "../llm-auth/types.js";

// ---------- EnvCredentialResolver ----------

describe("EnvCredentialResolver", () => {
  describe("openai provider", () => {
    it("resolves SYMPHONY_OPENAI_API_KEY when set", () => {
      const resolver = new EnvCredentialResolver({
        SYMPHONY_OPENAI_API_KEY: "sk-openai-123",
      });
      const cred = resolver.resolve("openai");
      expect(cred).toEqual({
        apiKey: "sk-openai-123",
        mode: "api-key",
        source: "env:SYMPHONY_OPENAI_API_KEY",
      });
    });

    it("falls back to SYMPHONY_CODEX_API_KEY when OPENAI key is absent", () => {
      const resolver = new EnvCredentialResolver({
        SYMPHONY_CODEX_API_KEY: "sk-codex-456",
      });
      const cred = resolver.resolve("openai");
      expect(cred).toEqual({
        apiKey: "sk-codex-456",
        mode: "api-key",
        source: "env:SYMPHONY_CODEX_API_KEY",
      });
    });

    it("falls back to SYMPHONY_TRIAGE_API_KEY when other keys are absent", () => {
      const resolver = new EnvCredentialResolver({
        SYMPHONY_TRIAGE_API_KEY: "sk-triage-789",
      });
      const cred = resolver.resolve("openai");
      expect(cred).toEqual({
        apiKey: "sk-triage-789",
        mode: "api-key",
        source: "env:SYMPHONY_TRIAGE_API_KEY",
      });
    });

    it("prefers SYMPHONY_OPENAI_API_KEY over fallbacks", () => {
      const resolver = new EnvCredentialResolver({
        SYMPHONY_OPENAI_API_KEY: "sk-primary",
        SYMPHONY_CODEX_API_KEY: "sk-codex",
        SYMPHONY_TRIAGE_API_KEY: "sk-triage",
      });
      const cred = resolver.resolve("openai");
      expect(cred?.apiKey).toBe("sk-primary");
      expect(cred?.source).toBe("env:SYMPHONY_OPENAI_API_KEY");
    });

    it("returns undefined when no openai keys are set", () => {
      const resolver = new EnvCredentialResolver({});
      expect(resolver.resolve("openai")).toBeUndefined();
    });
  });

  describe("openai-codex provider (OAuth)", () => {
    it("resolves OAuth token and accountId", () => {
      const resolver = new EnvCredentialResolver({
        SYMPHONY_CHATGPT_OAUTH_TOKEN: "oauth-token-abc",
        SYMPHONY_CHATGPT_ACCOUNT_ID: "acct-123",
      });
      const cred = resolver.resolve("openai-codex");
      expect(cred).toEqual({
        oauthToken: "oauth-token-abc",
        mode: "oauth",
        source: "env:SYMPHONY_CHATGPT_OAUTH_TOKEN",
        accountId: "acct-123",
      });
    });

    it("resolves OAuth token without accountId", () => {
      const resolver = new EnvCredentialResolver({
        SYMPHONY_CHATGPT_OAUTH_TOKEN: "oauth-token-abc",
      });
      const cred = resolver.resolve("openai-codex");
      expect(cred).toEqual({
        oauthToken: "oauth-token-abc",
        mode: "oauth",
        source: "env:SYMPHONY_CHATGPT_OAUTH_TOKEN",
      });
    });

    it("returns undefined when OAuth token is not set", () => {
      const resolver = new EnvCredentialResolver({});
      expect(resolver.resolve("openai-codex")).toBeUndefined();
    });
  });

  describe("anthropic provider", () => {
    it("resolves SYMPHONY_ANTHROPIC_API_KEY", () => {
      const resolver = new EnvCredentialResolver({
        SYMPHONY_ANTHROPIC_API_KEY: "sk-ant-123",
      });
      const cred = resolver.resolve("anthropic");
      expect(cred).toEqual({
        apiKey: "sk-ant-123",
        mode: "api-key",
        source: "env:SYMPHONY_ANTHROPIC_API_KEY",
      });
    });

    it("returns undefined when anthropic key is not set", () => {
      const resolver = new EnvCredentialResolver({});
      expect(resolver.resolve("anthropic")).toBeUndefined();
    });

    it("resolves OAuth token when SYMPHONY_ANTHROPIC_OAUTH_TOKEN is set", () => {
      const resolver = new EnvCredentialResolver({
        SYMPHONY_ANTHROPIC_OAUTH_TOKEN: "ant-oauth-token",
      });
      const cred = resolver.resolve("anthropic");
      expect(cred).toEqual({
        oauthToken: "ant-oauth-token",
        mode: "oauth",
        source: "env:SYMPHONY_ANTHROPIC_OAUTH_TOKEN",
      });
    });

    it("prefers OAuth token over API Key when both are set", () => {
      const resolver = new EnvCredentialResolver({
        SYMPHONY_ANTHROPIC_OAUTH_TOKEN: "ant-oauth-token",
        SYMPHONY_ANTHROPIC_API_KEY: "ant-api-key",
      });
      const cred = resolver.resolve("anthropic");
      expect(cred).toEqual({
        oauthToken: "ant-oauth-token",
        mode: "oauth",
        source: "env:SYMPHONY_ANTHROPIC_OAUTH_TOKEN",
      });
    });

    it("falls back to API Key when OAuth token is not set", () => {
      const resolver = new EnvCredentialResolver({
        SYMPHONY_ANTHROPIC_API_KEY: "ant-api-key",
      });
      const cred = resolver.resolve("anthropic");
      expect(cred).toEqual({
        apiKey: "ant-api-key",
        mode: "api-key",
        source: "env:SYMPHONY_ANTHROPIC_API_KEY",
      });
    });
  });

  describe("unknown provider", () => {
    it("returns undefined for unknown providerId", () => {
      const resolver = new EnvCredentialResolver({
        SYMPHONY_OPENAI_API_KEY: "sk-123",
      });
      expect(resolver.resolve("unknown-provider")).toBeUndefined();
    });
  });

  describe("empty string values", () => {
    it("treats empty string as not set", () => {
      const resolver = new EnvCredentialResolver({
        SYMPHONY_OPENAI_API_KEY: "",
      });
      expect(resolver.resolve("openai")).toBeUndefined();
    });
  });
});

// ---------- CredentialResolver (chain) ----------

describe("CredentialResolver", () => {
  const makeMockStore = (
    result: LLMCredential | undefined,
  ): LLMCredentialStore => ({
    resolve: (_providerId: string) => result,
  });

  it("returns credential from the first resolver that matches", () => {
    const first: LLMCredential = {
      apiKey: "first-key",
      mode: "api-key",
      source: "first",
    };
    const second: LLMCredential = {
      apiKey: "second-key",
      mode: "api-key",
      source: "second",
    };
    const resolver = new CredentialResolver([
      makeMockStore(first),
      makeMockStore(second),
    ]);
    expect(resolver.resolve("openai")).toBe(first);
  });

  it("falls back to second resolver when first returns undefined", () => {
    const second: LLMCredential = {
      apiKey: "second-key",
      mode: "api-key",
      source: "second",
    };
    const resolver = new CredentialResolver([
      makeMockStore(undefined),
      makeMockStore(second),
    ]);
    expect(resolver.resolve("openai")).toBe(second);
  });

  it("returns undefined when all resolvers return undefined", () => {
    const resolver = new CredentialResolver([
      makeMockStore(undefined),
      makeMockStore(undefined),
    ]);
    expect(resolver.resolve("openai")).toBeUndefined();
  });

  it("returns undefined when resolver list is empty", () => {
    const resolver = new CredentialResolver([]);
    expect(resolver.resolve("openai")).toBeUndefined();
  });
});

// ---------- buildDefaultCredentialResolver ----------

describe("buildDefaultCredentialResolver", () => {
  it("resolves openai with custom env", () => {
    const resolver = buildDefaultCredentialResolver({
      SYMPHONY_OPENAI_API_KEY: "sk-from-factory",
    });
    const cred = resolver.resolve("openai");
    expect(cred).toBeDefined();
    expect(cred?.apiKey).toBe("sk-from-factory");
    expect(cred?.source).toBe("env:SYMPHONY_OPENAI_API_KEY");
  });

  it("returns undefined when env has no relevant keys", () => {
    const resolver = buildDefaultCredentialResolver({});
    expect(resolver.resolve("openai")).toBeUndefined();
  });
});
