import { describe, expect, it } from "vitest";
import { type ClawProfile, clawProfileSchema } from "../claw-profile.js";

describe("ClawProfile", () => {
  const now = new Date().toISOString();

  const validProfile: ClawProfile = {
    profileId: "work-default",
    boundary: "work",
    displayName: "Work Profile",
    connectorBindingIds: [],
    isDefault: false,
    createdAt: now,
    updatedAt: now,
  };

  it("should parse a valid ClawProfile successfully", () => {
    const result = clawProfileSchema.parse(validProfile);
    expect(result.profileId).toBe("work-default");
    expect(result.boundary).toBe("work");
    expect(result.displayName).toBe("Work Profile");
  });

  it("should reject missing required profileId", () => {
    const { profileId: _, ...without } = validProfile;
    expect(() => clawProfileSchema.parse(without)).toThrow();
  });

  it("should reject missing required boundary", () => {
    const { boundary: _, ...without } = validProfile;
    expect(() => clawProfileSchema.parse(without)).toThrow();
  });

  it("should reject missing required displayName", () => {
    const { displayName: _, ...without } = validProfile;
    expect(() => clawProfileSchema.parse(without)).toThrow();
  });

  it("should reject invalid boundary value", () => {
    expect(() =>
      clawProfileSchema.parse({ ...validProfile, boundary: "public" }),
    ).toThrow();
  });

  it("should accept all valid boundary values", () => {
    for (const b of ["work", "private", "ambiguous"] as const) {
      const result = clawProfileSchema.parse({ ...validProfile, boundary: b });
      expect(result.boundary).toBe(b);
    }
  });

  it("should apply default connectorBindingIds=[]", () => {
    const { connectorBindingIds: _, ...without } = validProfile;
    const result = clawProfileSchema.parse(without);
    expect(result.connectorBindingIds).toEqual([]);
  });

  it("should apply default isDefault=false", () => {
    const { isDefault: _, ...without } = validProfile;
    const result = clawProfileSchema.parse(without);
    expect(result.isDefault).toBe(false);
  });

  it("should allow optional fields to be omitted", () => {
    const result = clawProfileSchema.parse(validProfile);
    expect(result.description).toBeUndefined();
    expect(result.executionProfileId).toBeUndefined();
    expect(result.credentialScopeId).toBeUndefined();
    expect(result.memoryScopeId).toBeUndefined();
  });

  it("should accept optional fields when provided", () => {
    const full = {
      ...validProfile,
      description: "Primary work profile",
      executionProfileId: "exec-1",
      credentialScopeId: "cred-1",
      memoryScopeId: "mem-1",
      connectorBindingIds: ["bind-1", "bind-2"],
      isDefault: true,
    };
    const result = clawProfileSchema.parse(full);
    expect(result.description).toBe("Primary work profile");
    expect(result.executionProfileId).toBe("exec-1");
    expect(result.credentialScopeId).toBe("cred-1");
    expect(result.memoryScopeId).toBe("mem-1");
    expect(result.connectorBindingIds).toEqual(["bind-1", "bind-2"]);
    expect(result.isDefault).toBe(true);
  });

  it("should reject empty profileId", () => {
    expect(() =>
      clawProfileSchema.parse({ ...validProfile, profileId: "" }),
    ).toThrow();
  });

  it("should reject empty displayName", () => {
    expect(() =>
      clawProfileSchema.parse({ ...validProfile, displayName: "" }),
    ).toThrow();
  });
});
