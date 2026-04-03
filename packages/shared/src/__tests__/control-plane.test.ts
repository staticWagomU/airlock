import { describe, expect, it } from "vitest";
import {
  syncDirectionSchema,
  controlPlaneContractSchema,
  type SyncDirection,
  type ControlPlaneContract,
} from "../control-plane.js";

describe("ControlPlane", () => {
  describe("syncDirectionSchema", () => {
    it("should accept 'server_to_client'", () => {
      expect(syncDirectionSchema.parse("server_to_client")).toBe(
        "server_to_client",
      );
    });

    it("should accept 'client_to_server'", () => {
      expect(syncDirectionSchema.parse("client_to_server")).toBe(
        "client_to_server",
      );
    });

    it("should accept 'bidirectional'", () => {
      expect(syncDirectionSchema.parse("bidirectional")).toBe("bidirectional");
    });

    it("should reject invalid direction", () => {
      expect(() => syncDirectionSchema.parse("unknown")).toThrow();
    });
  });

  describe("controlPlaneContractSchema", () => {
    const validContract: ControlPlaneContract = {
      authoritative: "server",
      syncDirection: "server_to_client",
      resources: {
        tasks: "server_to_client",
        ambientTasks: "server_to_client",
        sessions: "server_to_client",
        inbox: "client_to_server",
      },
      offlineFallback: true,
    };

    it("should validate a complete contract", () => {
      const result = controlPlaneContractSchema.parse(validContract);
      expect(result.authoritative).toBe("server");
      expect(result.syncDirection).toBe("server_to_client");
      expect(result.offlineFallback).toBe(true);
    });

    it("should validate resources sync directions individually", () => {
      const result = controlPlaneContractSchema.parse(validContract);
      expect(result.resources.tasks).toBe("server_to_client");
      expect(result.resources.inbox).toBe("client_to_server");
    });

    it("should accept 'server' and 'client' as authoritative", () => {
      expect(() =>
        controlPlaneContractSchema.parse({
          ...validContract,
          authoritative: "server",
        }),
      ).not.toThrow();
      expect(() =>
        controlPlaneContractSchema.parse({
          ...validContract,
          authoritative: "client",
        }),
      ).not.toThrow();
    });

    it("should reject invalid authoritative value", () => {
      expect(() =>
        controlPlaneContractSchema.parse({
          ...validContract,
          authoritative: "peer",
        }),
      ).toThrow();
    });

    it("should reject missing required fields", () => {
      expect(() => controlPlaneContractSchema.parse({})).toThrow();
    });

    it("should reject invalid syncDirection in resources", () => {
      expect(() =>
        controlPlaneContractSchema.parse({
          ...validContract,
          resources: {
            ...validContract.resources,
            tasks: "invalid_direction",
          },
        }),
      ).toThrow();
    });
  });
});
