import type {
  Executor,
  ExecutorLogChunk,
  ExecutorRunHandle,
  ExecutorRunStatus,
  ExecutorStartRequest,
} from "@airlock/shared";
import { describe, expect, it } from "vitest";
import { ExecutorRegistry } from "../executor-registry.js";

describe("ExecutorRegistry", () => {
  it("resolves a registered executor by kind", () => {
    const executor = mockExecutor("ssh-pc");
    const registry = new ExecutorRegistry();
    registry.register({ allowedBoundaries: ["private"], executor });

    expect(
      registry.resolve({ boundary: "private", kind: "ssh-pc" }),
    ).toMatchObject({
      executor,
      ok: true,
    });
  });

  it("returns a blocked reason for unregistered executor kinds", () => {
    const registry = new ExecutorRegistry();

    expect(
      registry.resolve({ boundary: "private", kind: "exe-dev" }),
    ).toMatchObject({
      ok: false,
      reason: "executor not registered: exe-dev",
    });
  });

  it("rejects boundary policy violations before dispatch", () => {
    const registry = new ExecutorRegistry();
    registry.register({
      allowedBoundaries: ["private"],
      executor: mockExecutor("ssh-pc"),
    });

    expect(
      registry.resolve({ boundary: "work", kind: "ssh-pc" }),
    ).toMatchObject({
      ok: false,
      reason: expect.stringContaining("not allowed"),
    });
  });

  it("rejects ambiguous boundary before dispatch", () => {
    const registry = new ExecutorRegistry();
    registry.register({
      allowedBoundaries: ["private"],
      executor: mockExecutor("ssh-pc"),
    });

    expect(
      registry.resolve({ boundary: "ambiguous", kind: "ssh-pc" }),
    ).toMatchObject({
      ok: false,
      reason: expect.stringContaining("ambiguous"),
    });
  });

  it("checks executor availability before dispatch", () => {
    const registry = new ExecutorRegistry();
    registry.register({
      allowedBoundaries: ["private"],
      executor: mockExecutor("ssh-pc"),
      isAvailable: () => false,
    });

    expect(
      registry.resolve({ boundary: "private", kind: "ssh-pc" }),
    ).toMatchObject({
      ok: false,
      reason: "executor unavailable: ssh-pc",
    });
  });
});

function mockExecutor(kind: Executor["kind"]): Executor {
  return {
    kind,
    async logs(): Promise<ExecutorLogChunk> {
      return { cursor: "0", entries: [] };
    },
    async resume(): Promise<void> {},
    async start(request: ExecutorStartRequest): Promise<ExecutorRunHandle> {
      return { executorRunHandle: "handle", runId: request.runId };
    },
    async status(): Promise<ExecutorRunStatus> {
      return { state: "running" };
    },
    async stop(): Promise<void> {},
  };
}
