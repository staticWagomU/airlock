import { describe, expect, it } from "vitest";
import {
  evaluateSshPcDispatchPolicy,
  type SshPcExecutorHostConfig,
  sshPcExecutorConfigSchema,
  sshPcExecutorHostConfigSchema,
} from "../ssh-pc-executor.js";

const hostConfig = {
  id: "mac-mini",
  host: "mac-mini.local",
  user: "airlock",
  workspaceRoot: "/Users/airlock/workspaces",
  maxConcurrentRuns: 2,
  allowedBoundaries: ["private"] as const,
};

describe("SshPcExecutor config", () => {
  it("validates host connection settings and defaults port to 22", () => {
    const result = sshPcExecutorHostConfigSchema.parse(hostConfig);
    expect(result.port).toBe(22);
    expect(result.maxConcurrentRuns).toBe(2);
  });

  it("accepts explicit port and identity file", () => {
    const result = sshPcExecutorHostConfigSchema.parse({
      ...hostConfig,
      identityFile: "~/.ssh/id_ed25519",
      port: 2222,
    });
    expect(result.identityFile).toBe("~/.ssh/id_ed25519");
    expect(result.port).toBe(2222);
  });

  it("rejects invalid concurrency and port", () => {
    expect(() =>
      sshPcExecutorHostConfigSchema.parse({
        ...hostConfig,
        maxConcurrentRuns: 0,
      }),
    ).toThrow();
    expect(() =>
      sshPcExecutorHostConfigSchema.parse({ ...hostConfig, port: 70000 }),
    ).toThrow();
  });

  it("rejects ambiguous as an allowed boundary", () => {
    expect(() =>
      sshPcExecutorHostConfigSchema.parse({
        ...hostConfig,
        allowedBoundaries: ["ambiguous"],
      }),
    ).toThrow();
  });

  it("validates a config with multiple hosts", () => {
    const result = sshPcExecutorConfigSchema.parse({
      hosts: [
        hostConfig,
        {
          ...hostConfig,
          id: "workstation",
          allowedBoundaries: ["work"],
        },
      ],
    });
    expect(result.hosts).toHaveLength(2);
  });

  it("allows dispatch only for host boundary policy", () => {
    expect(
      evaluateSshPcDispatchPolicy(parsedHostConfig(), "private"),
    ).toMatchObject({
      allowed: true,
    });
    expect(
      evaluateSshPcDispatchPolicy(parsedHostConfig(), "work"),
    ).toMatchObject({
      allowed: false,
      reason: expect.stringContaining("not allowed"),
    });
  });

  it("rejects ambiguous dispatch before executor start", () => {
    expect(
      evaluateSshPcDispatchPolicy(parsedHostConfig(), "ambiguous"),
    ).toMatchObject({
      allowed: false,
      reason: expect.stringContaining("ambiguous"),
    });
  });
});

function parsedHostConfig(): SshPcExecutorHostConfig {
  return sshPcExecutorHostConfigSchema.parse(hostConfig);
}
