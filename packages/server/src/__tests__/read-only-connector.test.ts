import { describe, expect, it } from "vitest";
import {
  createReadOnlyConnector,
  DEFAULT_READ_ONLY_CONNECTOR_CAPABILITIES,
  MockConnectorRegistry,
  supportsOperation,
} from "../connectors/read-only-connector.js";

describe("read-only connector abstraction", () => {
  it("maps access profiles to read and draft support", () => {
    const readOnly = createReadOnlyConnector({
      kind: "calendar",
      accessProfile: "read-only",
    });
    const draftOnly = createReadOnlyConnector({
      kind: "line_works",
      accessProfile: "draft-only",
    });

    expect(readOnly.supports("read")).toBe(true);
    expect(readOnly.supports("draft")).toBe(false);
    expect(draftOnly.supports("read")).toBe(false);
    expect(draftOnly.supports("draft")).toBe(true);
  });

  it("exposes the default connector capabilities for email, slack, calendar, and line_works", () => {
    const registry = new MockConnectorRegistry();

    expect(registry.list()).toHaveLength(
      DEFAULT_READ_ONLY_CONNECTOR_CAPABILITIES.length,
    );
    expect(registry.get("email")?.accessProfile).toBe("read-only");
    expect(registry.get("slack")?.accessProfile).toBe("draft-only");
    expect(registry.get("calendar")?.accessProfile).toBe("read-only");
    expect(registry.get("line_works")?.accessProfile).toBe("draft-only");
  });

  it("supports custom capability sets and unknown connectors are unsupported", () => {
    const registry = new MockConnectorRegistry([
      { kind: "email", accessProfile: "draft-only" },
      { kind: "slack", accessProfile: "read-only" },
    ]);

    expect(registry.supports("email", "draft")).toBe(true);
    expect(registry.supports("email", "read")).toBe(false);
    expect(registry.supports("slack", "read")).toBe(true);
    expect(registry.get("calendar")).toBeUndefined();
    expect(supportsOperation("read-only", "read")).toBe(true);
  });
});
