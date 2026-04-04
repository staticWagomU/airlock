import { describe, expect, it } from "vitest";
import {
  type CredentialScope,
  credentialScopeSchema,
  credentialStorageSchema,
} from "../credential-scope.js";

describe("CredentialScope", () => {
  const validScope: Omit<CredentialScope, "preferredStorage"> = {
    scopeId: "openai-work",
    boundary: "work",
    providerOrConnectorKind: "openai",
  };

  it("should parse a valid CredentialScope successfully", () => {
    const result = credentialScopeSchema.parse(validScope);
    expect(result.scopeId).toBe("openai-work");
    expect(result.boundary).toBe("work");
    expect(result.providerOrConnectorKind).toBe("openai");
  });

  it("should reject missing required scopeId", () => {
    const { scopeId: _, ...without } = validScope;
    expect(() => credentialScopeSchema.parse(without)).toThrow();
  });

  it("should reject missing required boundary", () => {
    const { boundary: _, ...without } = validScope;
    expect(() => credentialScopeSchema.parse(without)).toThrow();
  });

  it("should reject missing required providerOrConnectorKind", () => {
    const { providerOrConnectorKind: _, ...without } = validScope;
    expect(() => credentialScopeSchema.parse(without)).toThrow();
  });

  it("should apply default preferredStorage='env'", () => {
    const result = credentialScopeSchema.parse(validScope);
    expect(result.preferredStorage).toBe("env");
  });

  it("should accept all storage types", () => {
    for (const storage of [
      "env",
      "config",
      "auth_profile",
      "keychain",
    ] as const) {
      const result = credentialStorageSchema.parse(storage);
      expect(result).toBe(storage);
    }
  });

  it("should reject invalid storage type", () => {
    expect(() => credentialStorageSchema.parse("database")).toThrow();
  });

  it("should reject invalid boundary value", () => {
    expect(() =>
      credentialScopeSchema.parse({ ...validScope, boundary: "shared" }),
    ).toThrow();
  });

  it("should accept all valid boundary values", () => {
    for (const b of ["work", "private", "ambiguous"] as const) {
      const result = credentialScopeSchema.parse({ ...validScope, boundary: b });
      expect(result.boundary).toBe(b);
    }
  });

  it("should allow optional fields to be omitted", () => {
    const result = credentialScopeSchema.parse(validScope);
    expect(result.profileId).toBeUndefined();
    expect(result.accountIdentity).toBeUndefined();
    expect(result.envPrefix).toBeUndefined();
    expect(result.configPath).toBeUndefined();
  });

  it("should accept optional fields when provided", () => {
    const full = {
      ...validScope,
      profileId: "work-default",
      accountIdentity: "work-email-primary",
      envPrefix: "SYMPHONY_OPENAI",
      configPath: "providers.openai.apiKey",
    };
    const result = credentialScopeSchema.parse(full);
    expect(result.profileId).toBe("work-default");
    expect(result.accountIdentity).toBe("work-email-primary");
    expect(result.envPrefix).toBe("SYMPHONY_OPENAI");
    expect(result.configPath).toBe("providers.openai.apiKey");
  });

  it("should reject empty scopeId", () => {
    expect(() =>
      credentialScopeSchema.parse({ ...validScope, scopeId: "" }),
    ).toThrow();
  });

  it("should reject empty providerOrConnectorKind", () => {
    expect(() =>
      credentialScopeSchema.parse({
        ...validScope,
        providerOrConnectorKind: "",
      }),
    ).toThrow();
  });
});
