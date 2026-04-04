import { describe, expect, it } from "vitest";
import { taskPacketSchema } from "../task-packet.js";

const validPacket = {
  packetId: "pkt-001",
  boundary: "work" as const,
  requester: "work_crew" as const,
  executionTarget: "local" as const,
  repo: { path: "/tmp/repo" },
  objective: {
    title: "Fix auth bug",
    description: "Investigate and fix the authentication failure",
  },
  context: {
    summary: "Auth module is returning 401 for valid tokens",
  },
  memoryRefs: {},
  permissions: {
    filesystem: "workspace_write" as const,
    network: "limited" as const,
    git: "branch_write" as const,
    externalComms: "forbidden" as const,
  },
  tools: { allow: ["claude_code" as const] },
  outputs: {
    requirePatch: true,
    requireSummary: true,
    requireTestResults: false,
  },
  provenance: {
    taskId: "task-001",
    createdAt: "2026-04-04T00:00:00Z",
  },
};

describe("taskPacketSchema", () => {
  describe("executionProfileRef", () => {
    it("parses successfully with executionProfileRef", () => {
      const result = taskPacketSchema.parse({
        ...validPacket,
        executionProfileRef: "profile-work-default",
      });
      expect(result.executionProfileRef).toBe("profile-work-default");
    });

    it("parses successfully without executionProfileRef (backward compat)", () => {
      const result = taskPacketSchema.parse(validPacket);
      expect(result.executionProfileRef).toBeUndefined();
    });
  });

  describe("credentialScopeRef", () => {
    it("parses successfully with credentialScopeRef", () => {
      const result = taskPacketSchema.parse({
        ...validPacket,
        credentialScopeRef: "scope-github-work",
      });
      expect(result.credentialScopeRef).toBe("scope-github-work");
    });

    it("parses successfully without credentialScopeRef (backward compat)", () => {
      const result = taskPacketSchema.parse(validPacket);
      expect(result.credentialScopeRef).toBeUndefined();
    });
  });

  describe("both refs together", () => {
    it("parses successfully with both executionProfileRef and credentialScopeRef", () => {
      const result = taskPacketSchema.parse({
        ...validPacket,
        executionProfileRef: "profile-private",
        credentialScopeRef: "scope-personal-gh",
      });
      expect(result.executionProfileRef).toBe("profile-private");
      expect(result.credentialScopeRef).toBe("scope-personal-gh");
    });

    it("preserves both refs through round-trip parse", () => {
      const input = {
        ...validPacket,
        executionProfileRef: "ep-1",
        credentialScopeRef: "cs-1",
      };
      const result = taskPacketSchema.parse(input);
      expect(result.executionProfileRef).toBe(input.executionProfileRef);
      expect(result.credentialScopeRef).toBe(input.credentialScopeRef);
    });
  });

  describe("backward compatibility", () => {
    it("parses a packet without either ref field", () => {
      const result = taskPacketSchema.parse(validPacket);
      expect(result.packetId).toBe("pkt-001");
      expect(result.executionProfileRef).toBeUndefined();
      expect(result.credentialScopeRef).toBeUndefined();
    });
  });
});
