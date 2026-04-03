import { describe, expect, it } from "vitest";
import {
  MockConnectorRegistry,
  type ConnectorCapability,
} from "../connectors/read-only-connector.js";
import {
  MockReadOnlyConnectorSource,
  type ReadOnlyConnectorRecord,
} from "../connectors/mock-read-only-source.js";
import {
  CapabilityAwareConnectorSource,
  ConnectorOperationError,
  validateConnectorCapabilities,
} from "../connectors/capability-aware-connector-source.js";

const TEST_RECORDS: ReadOnlyConnectorRecord[] = [
  {
    id: "email-1",
    kind: "email",
    accountId: "work-email-primary",
    capturedAt: "2026-04-03T00:00:00Z",
    title: "Test email",
    text: "Test email body",
  },
  {
    id: "slack-1",
    kind: "slack",
    accountId: "work-slack-primary",
    capturedAt: "2026-04-03T00:00:00Z",
    title: "Test slack",
    text: "Test slack body",
  },
];

describe("ConnectorOperationError", () => {
  it("includes kind, requested operation, and available profile in message", () => {
    const error = new ConnectorOperationError(
      "email",
      "draft",
      "read-only",
    );

    expect(error).toBeInstanceOf(Error);
    expect(error).toBeInstanceOf(ConnectorOperationError);
    expect(error.kind).toBe("email");
    expect(error.requestedOperation).toBe("draft");
    expect(error.availableProfile).toBe("read-only");
    expect(error.message).toContain("email");
    expect(error.message).toContain("draft");
    expect(error.message).toContain("read-only");
  });

  it("reports undefined profile when connector kind is not registered", () => {
    const error = new ConnectorOperationError(
      "calendar",
      "read",
      undefined,
    );

    expect(error.kind).toBe("calendar");
    expect(error.requestedOperation).toBe("read");
    expect(error.availableProfile).toBeUndefined();
    expect(error.message).toContain("calendar");
    expect(error.message).toContain("not registered");
  });
});

describe("CapabilityAwareConnectorSource", () => {
  it("allows list() on a read-only connector requesting read operation", async () => {
    const registry = new MockConnectorRegistry([
      { kind: "email", accessProfile: "read-only" },
    ]);
    const inner = new MockReadOnlyConnectorSource(TEST_RECORDS);
    const source = new CapabilityAwareConnectorSource(inner, registry);

    const records = await source.list("email", { accountId: "work-email-primary" });

    expect(records).toHaveLength(1);
    expect(records[0]!.id).toBe("email-1");
  });

  it("allows list() on a draft-only connector", async () => {
    const registry = new MockConnectorRegistry([
      { kind: "slack", accessProfile: "draft-only" },
    ]);
    const inner = new MockReadOnlyConnectorSource(TEST_RECORDS);
    const source = new CapabilityAwareConnectorSource(inner, registry);

    const records = await source.list("slack");

    expect(records).toHaveLength(1);
    expect(records[0]!.id).toBe("slack-1");
  });

  it("throws ConnectorOperationError for an unregistered connector kind", async () => {
    const registry = new MockConnectorRegistry([
      { kind: "email", accessProfile: "read-only" },
    ]);
    const inner = new MockReadOnlyConnectorSource(TEST_RECORDS);
    const source = new CapabilityAwareConnectorSource(inner, registry);

    await expect(source.list("calendar")).rejects.toThrow(ConnectorOperationError);
    await expect(source.list("calendar")).rejects.toThrow("not registered");
  });

  it("includes diagnostic properties in error for unregistered kind", async () => {
    const registry = new MockConnectorRegistry([]);
    const inner = new MockReadOnlyConnectorSource(TEST_RECORDS);
    const source = new CapabilityAwareConnectorSource(inner, registry);

    try {
      await source.list("email");
      expect.fail("Expected ConnectorOperationError");
    } catch (err) {
      expect(err).toBeInstanceOf(ConnectorOperationError);
      const error = err as ConnectorOperationError;
      expect(error.kind).toBe("email");
      expect(error.requestedOperation).toBe("read");
      expect(error.availableProfile).toBeUndefined();
    }
  });

  it("delegates options to the inner source", async () => {
    const registry = new MockConnectorRegistry([
      { kind: "email", accessProfile: "read-only" },
    ]);
    const records: ReadOnlyConnectorRecord[] = [
      {
        id: "e1",
        kind: "email",
        accountId: "a1",
        capturedAt: "2026-04-03T00:00:00Z",
        text: "one",
      },
      {
        id: "e2",
        kind: "email",
        accountId: "a1",
        capturedAt: "2026-04-03T00:00:00Z",
        text: "two",
      },
      {
        id: "e3",
        kind: "email",
        accountId: "a2",
        capturedAt: "2026-04-03T00:00:00Z",
        text: "three",
      },
    ];
    const inner = new MockReadOnlyConnectorSource(records);
    const source = new CapabilityAwareConnectorSource(inner, registry);

    const result = await source.list("email", { accountId: "a1", limit: 1 });
    expect(result).toHaveLength(1);
    expect(result[0]!.accountId).toBe("a1");
  });
});

describe("ConnectorRegistry validation", () => {
  it("rejects registration of connector with conflicting capabilities", () => {
    const capabilities: ConnectorCapability[] = [
      { kind: "email", accessProfile: "read-only" },
      { kind: "email", accessProfile: "draft-only" },
    ];

    const errors = validateConnectorCapabilities(capabilities);
    expect(errors).toHaveLength(1);
    expect(errors[0]).toContain("email");
    expect(errors[0]).toContain("conflicting");
  });

  it("returns empty errors for valid capabilities", () => {
    const capabilities: ConnectorCapability[] = [
      { kind: "email", accessProfile: "read-only" },
      { kind: "slack", accessProfile: "draft-only" },
    ];

    const errors = validateConnectorCapabilities(capabilities);
    expect(errors).toHaveLength(0);
  });
});
