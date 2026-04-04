import { describe, expect, it } from "vitest";
import {
  type AuditLogEntry,
  auditActionSchema,
  auditLogEntrySchema,
} from "../audit-log.js";

describe("AuditLogEntry", () => {
  const validEntry: AuditLogEntry = {
    id: "audit-001",
    taskId: "task-123",
    action: "approve",
    timestamp: "2026-04-04T10:00:00Z",
  };

  it("should parse a valid entry successfully", () => {
    const result = auditLogEntrySchema.parse(validEntry);
    expect(result.id).toBe("audit-001");
    expect(result.taskId).toBe("task-123");
    expect(result.action).toBe("approve");
    expect(result.timestamp).toBe("2026-04-04T10:00:00Z");
  });

  it("should accept all 8 action types", () => {
    const actions = [
      "approve",
      "reject",
      "hold",
      "dispatch",
      "complete",
      "cancel",
      "reassign",
      "escalate",
    ] as const;
    for (const action of actions) {
      const result = auditActionSchema.parse(action);
      expect(result).toBe(action);
    }
  });

  it("should reject invalid action type", () => {
    expect(() =>
      auditLogEntrySchema.parse({ ...validEntry, action: "delete" }),
    ).toThrow();
  });

  it("should reject missing required id", () => {
    const { id: _, ...without } = validEntry;
    expect(() => auditLogEntrySchema.parse(without)).toThrow();
  });

  it("should reject missing required taskId", () => {
    const { taskId: _, ...without } = validEntry;
    expect(() => auditLogEntrySchema.parse(without)).toThrow();
  });

  it("should reject missing required action", () => {
    const { action: _, ...without } = validEntry;
    expect(() => auditLogEntrySchema.parse(without)).toThrow();
  });

  it("should reject missing required timestamp", () => {
    const { timestamp: _, ...without } = validEntry;
    expect(() => auditLogEntrySchema.parse(without)).toThrow();
  });

  it("should allow optional fields to be omitted", () => {
    const result = auditLogEntrySchema.parse(validEntry);
    expect(result.boundary).toBeUndefined();
    expect(result.packetId).toBeUndefined();
    expect(result.executionProfileRef).toBeUndefined();
    expect(result.details).toBeUndefined();
  });

  it("should accept optional fields when provided", () => {
    const full = {
      ...validEntry,
      boundary: "work" as const,
      packetId: "pkt-456",
      executionProfileRef: "profile-ref-001",
      details: { reason: "manual approval", reviewer: "user-1" },
    };
    const result = auditLogEntrySchema.parse(full);
    expect(result.boundary).toBe("work");
    expect(result.packetId).toBe("pkt-456");
    expect(result.executionProfileRef).toBe("profile-ref-001");
    expect(result.details).toEqual({
      reason: "manual approval",
      reviewer: "user-1",
    });
  });

  it("should reject invalid timestamp format", () => {
    expect(() =>
      auditLogEntrySchema.parse({
        ...validEntry,
        timestamp: "2026-04-04 10:00:00",
      }),
    ).toThrow();

    expect(() =>
      auditLogEntrySchema.parse({
        ...validEntry,
        timestamp: "not-a-date",
      }),
    ).toThrow();
  });
});
