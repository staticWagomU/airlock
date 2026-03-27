import { describe, expect, it } from "vitest";
import { spawnCliProcess, type CliOutputEvent } from "../cli-process.js";

describe("spawnCliProcess", () => {
  it("streams stdout output events", async () => {
    const proc = spawnCliProcess({
      command: "echo",
      args: ["hello"],
      cwd: "/tmp",
    });

    const events: CliOutputEvent[] = [];
    for await (const event of proc.output()) {
      events.push(event);
    }

    const stdoutEvents = events.filter((e) => e.stream === "stdout");
    expect(stdoutEvents.length).toBeGreaterThanOrEqual(1);
    const combined = stdoutEvents.map((e) => e.data).join("");
    expect(combined.trim()).toBe("hello");
  });

  it("streams stderr output events", async () => {
    const proc = spawnCliProcess({
      command: "node",
      args: ["-e", 'process.stderr.write("oops")'],
      cwd: "/tmp",
    });

    const events: CliOutputEvent[] = [];
    for await (const event of proc.output()) {
      events.push(event);
    }

    const stderrEvents = events.filter((e) => e.stream === "stderr");
    expect(stderrEvents.length).toBeGreaterThanOrEqual(1);
    const combined = stderrEvents.map((e) => e.data).join("");
    expect(combined).toContain("oops");
  });

  it("returns exit result with code 0 for successful command", async () => {
    const proc = spawnCliProcess({
      command: "echo",
      args: ["hello"],
      cwd: "/tmp",
    });

    // Drain output so the process can finish
    for await (const _ of proc.output()) {
      // consume
    }

    const result = await proc.waitForExit();
    expect(result.code).toBe(0);
    expect(result.signal).toBeNull();
  });

  it("returns exit result with non-zero code for failing command", async () => {
    const proc = spawnCliProcess({
      command: "node",
      args: ["-e", "process.exit(42)"],
      cwd: "/tmp",
    });

    for await (const _ of proc.output()) {
      // consume
    }

    const result = await proc.waitForExit();
    expect(result.code).toBe(42);
    expect(result.signal).toBeNull();
  });

  it("can kill a running process", async () => {
    const proc = spawnCliProcess({
      command: "sleep",
      args: ["60"],
      cwd: "/tmp",
    });

    expect(proc.running).toBe(true);
    proc.kill();

    const result = await proc.waitForExit();
    // Process was killed by signal, so code is null and signal is SIGTERM
    expect(proc.running).toBe(false);
    expect(result.signal).toBe("SIGTERM");
  });

  it("handles timeout by killing the process", async () => {
    const proc = spawnCliProcess({
      command: "sleep",
      args: ["60"],
      cwd: "/tmp",
      timeoutMs: 200,
    });

    const result = await proc.waitForExit();
    expect(proc.running).toBe(false);
    // Timeout sends SIGKILL
    expect(result.signal).toBe("SIGKILL");
  });

  it("has a defined pid after spawn", () => {
    const proc = spawnCliProcess({
      command: "echo",
      args: ["hello"],
      cwd: "/tmp",
    });

    expect(proc.pid).toBeDefined();
    expect(typeof proc.pid).toBe("number");

    // Cleanup
    proc.kill();
  });

  it("includes ISO 8601 timestamps in output events", async () => {
    const proc = spawnCliProcess({
      command: "echo",
      args: ["ts-test"],
      cwd: "/tmp",
    });

    const events: CliOutputEvent[] = [];
    for await (const event of proc.output()) {
      events.push(event);
    }

    expect(events.length).toBeGreaterThanOrEqual(1);
    // ISO 8601 pattern check
    for (const event of events) {
      expect(event.timestamp).toMatch(/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}/);
    }
  });
});
