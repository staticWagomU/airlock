import { describe, expect, it } from "vitest";
import {
  type ConnectorBinding,
  connectorBindingSchema,
} from "../connector-binding.js";

describe("ConnectorBinding", () => {
  const validBinding: Omit<
    ConnectorBinding,
    "allowedProfiles" | "allowedModes" | "enabled"
  > = {
    bindingId: "work-email-bind",
    connectorKind: "email",
    boundary: "work",
  };

  it("should parse a valid ConnectorBinding successfully", () => {
    const result = connectorBindingSchema.parse(validBinding);
    expect(result.bindingId).toBe("work-email-bind");
    expect(result.connectorKind).toBe("email");
    expect(result.boundary).toBe("work");
  });

  it("should accept all connector kinds", () => {
    for (const kind of [
      "email",
      "slack",
      "calendar",
      "line_works",
      "todo_text",
      "manual",
      "system",
    ] as const) {
      const result = connectorBindingSchema.parse({
        ...validBinding,
        connectorKind: kind,
      });
      expect(result.connectorKind).toBe(kind);
    }
  });

  it("should reject invalid connector kind", () => {
    expect(() =>
      connectorBindingSchema.parse({
        ...validBinding,
        connectorKind: "discord",
      }),
    ).toThrow();
  });

  it("should apply default allowedModes=['read']", () => {
    const result = connectorBindingSchema.parse(validBinding);
    expect(result.allowedModes).toEqual(["read"]);
  });

  it("should apply default enabled=true", () => {
    const result = connectorBindingSchema.parse(validBinding);
    expect(result.enabled).toBe(true);
  });

  it("should apply default allowedProfiles=[]", () => {
    const result = connectorBindingSchema.parse(validBinding);
    expect(result.allowedProfiles).toEqual([]);
  });

  it("should reject missing required bindingId", () => {
    const { bindingId: _, ...without } = validBinding;
    expect(() => connectorBindingSchema.parse(without)).toThrow();
  });

  it("should reject missing required connectorKind", () => {
    const { connectorKind: _, ...without } = validBinding;
    expect(() => connectorBindingSchema.parse(without)).toThrow();
  });

  it("should reject missing required boundary", () => {
    const { boundary: _, ...without } = validBinding;
    expect(() => connectorBindingSchema.parse(without)).toThrow();
  });

  it("should reject empty bindingId", () => {
    expect(() =>
      connectorBindingSchema.parse({ ...validBinding, bindingId: "" }),
    ).toThrow();
  });

  it("should accept optional fields when provided", () => {
    const full = {
      ...validBinding,
      accountId: "work-email-primary",
      workspaceId: "workspace-1",
      label: "Work Email Binding",
      allowedProfiles: ["profile-1", "profile-2"],
      allowedModes: ["read", "draft", "write"] as const,
      enabled: false,
    };
    const result = connectorBindingSchema.parse(full);
    expect(result.accountId).toBe("work-email-primary");
    expect(result.workspaceId).toBe("workspace-1");
    expect(result.label).toBe("Work Email Binding");
    expect(result.allowedProfiles).toEqual(["profile-1", "profile-2"]);
    expect(result.allowedModes).toEqual(["read", "draft", "write"]);
    expect(result.enabled).toBe(false);
  });

  it("should allow optional fields to be omitted", () => {
    const result = connectorBindingSchema.parse(validBinding);
    expect(result.accountId).toBeUndefined();
    expect(result.workspaceId).toBeUndefined();
    expect(result.label).toBeUndefined();
  });

  it("should accept all valid capability modes", () => {
    for (const mode of ["read", "draft", "write", "send"] as const) {
      const result = connectorBindingSchema.parse({
        ...validBinding,
        allowedModes: [mode],
      });
      expect(result.allowedModes).toEqual([mode]);
    }
  });
});
