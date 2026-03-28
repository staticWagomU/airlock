import { EventEmitter } from "node:events";
import type { Writable } from "node:stream";
import type { AgentEvent, TaskMarkdown } from "@symphony/shared";
import { describe, expect, it, vi } from "vitest";
import { ClaudeCodeRunner } from "../claude-code-runner.js";
import type { SpawnFn } from "../cli-process.js";

/**
 * Helper to create a minimal TaskMarkdown for testing.
 */
const makeTask = (overrides?: Partial<TaskMarkdown>): TaskMarkdown => ({
  id: "test-001",
  source_line: "Test task",
  state: "claimed",
  mode: "ai",
  repo: "test-repo",
  host: "",
  agent: "",
  priority: 0,
  created_at: "2026-01-01T00:00:00.000Z",
  updated_at: "2026-01-01T00:00:00.000Z",
  workspace: "/tmp/test",
  branch: "",
  blocked_by: [],
  retry_count: 0,
  lease_token: null,
  ...overrides,
});

/**
 * Creates a mock child process that behaves like a ChildProcess from spawn().
 * Returns the mock child process and controls to emit data / close it.
 */
function createMockChildProcess() {
  const childEmitter = new EventEmitter();

  const stdoutEmitter = new EventEmitter();
  const stderrEmitter = new EventEmitter();

  // Minimal stdin mock
  const stdinMock = {
    write: vi.fn(),
  };

  // Attach stdout, stderr, stdin as properties
  const child = Object.assign(childEmitter, {
    stdout: stdoutEmitter,
    stderr: stderrEmitter,
    stdin: stdinMock as unknown as Writable,
    pid: 12345,
    kill: vi.fn((signal?: string) => {
      // Simulate process being killed
      process.nextTick(() => {
        childEmitter.emit("close", null, signal ?? "SIGTERM");
      });
      return true;
    }),
  });

  return {
    child: child as unknown as ReturnType<SpawnFn>,
    emitStdout(data: string) {
      stdoutEmitter.emit("data", Buffer.from(data, "utf-8"));
    },
    emitStderr(data: string) {
      stderrEmitter.emit("data", Buffer.from(data, "utf-8"));
    },
    close(code: number | null, signal: string | null = null) {
      process.nextTick(() => {
        childEmitter.emit("close", code, signal);
      });
    },
  };
}

describe("ClaudeCodeRunner", () => {
  it("initializes a session with correct fields", async () => {
    const runner = new ClaudeCodeRunner();
    const session = await runner.initialize("/tmp/workspace", makeTask());

    expect(session.sessionId).toHaveLength(8);
    expect(session.threadId).toHaveLength(8);
    expect(session.turnId).toHaveLength(8);
    expect(session.workspacePath).toBe("/tmp/workspace");
    expect(session.taskId).toBe("test-001");
  });

  it("spawns claude CLI with correct arguments", async () => {
    const mock = createMockChildProcess();
    const spawnFn = vi.fn(() => mock.child) as unknown as SpawnFn;

    const runner = new ClaudeCodeRunner({ spawnFn });
    const session = await runner.initialize("/tmp/workspace", makeTask());

    // Start the generator but don't consume fully yet
    const gen = runner.run(session, "Fix the bug");

    // Get first event to trigger the spawn
    const firstResult = await gen.next();
    expect(firstResult.done).toBe(false);

    // Verify spawnFn was called with the correct arguments
    expect(spawnFn).toHaveBeenCalledTimes(1);
    const [cmd, args, opts] = vi.mocked(spawnFn).mock.calls[0];
    expect(cmd).toBe("claude");
    expect(args).toEqual([
      "--print",
      "--output-format",
      "stream-json",
      "-p",
      "Fix the bug",
    ]);
    expect(opts.cwd).toBe("/tmp/workspace");

    // Clean up: close the mock process
    mock.close(0);
    // Drain remaining events
    for await (const _ of { [Symbol.asyncIterator]: () => gen }) {
      // consume
    }
  });

  it("yields log events from CLI stdout output", async () => {
    const mock = createMockChildProcess();
    const spawnFn = vi.fn(() => mock.child) as unknown as SpawnFn;

    const runner = new ClaudeCodeRunner({ spawnFn });
    const session = await runner.initialize("/tmp/workspace", makeTask());

    const events: AgentEvent[] = [];
    const gen = runner.run(session, "Do something");

    // Get initial log event (CLI starting message)
    const first = await gen.next();
    if (!first.done) events.push(first.value);

    // Emit stdout with a JSON line
    mock.emitStdout('{"content":"Hello from claude"}\n');

    // Close the process with success
    mock.close(0);

    // Drain remaining events
    for await (const event of { [Symbol.asyncIterator]: () => gen }) {
      events.push(event);
    }

    const logEvents = events.filter((e) => e.type === "log");
    expect(logEvents.length).toBeGreaterThanOrEqual(2);
    // First log is the "Starting CLI" message
    expect(logEvents[0].payload.message).toContain(
      "[claude-code] Starting CLI",
    );
    // Second log should contain the parsed content
    expect(logEvents[1].payload.message).toBe("Hello from claude");
  });

  it("yields log events from CLI stderr output", async () => {
    const mock = createMockChildProcess();
    const spawnFn = vi.fn(() => mock.child) as unknown as SpawnFn;

    const runner = new ClaudeCodeRunner({ spawnFn });
    const session = await runner.initialize("/tmp/workspace", makeTask());

    const events: AgentEvent[] = [];
    const gen = runner.run(session, "Do something");

    // Get initial log event
    const first = await gen.next();
    if (!first.done) events.push(first.value);

    // Emit stderr
    mock.emitStderr("Warning: something happened");

    // Close the process
    mock.close(0);

    for await (const event of { [Symbol.asyncIterator]: () => gen }) {
      events.push(event);
    }

    const stderrLogs = events.filter(
      (e) =>
        e.type === "log" &&
        typeof e.payload.message === "string" &&
        e.payload.message.includes("[claude-code:stderr]"),
    );
    expect(stderrLogs.length).toBeGreaterThanOrEqual(1);
    expect(stderrLogs[0].payload.message).toContain(
      "Warning: something happened",
    );
  });

  it("sets status to completed after successful run (exit code 0)", async () => {
    const mock = createMockChildProcess();
    const spawnFn = vi.fn(() => mock.child) as unknown as SpawnFn;

    const runner = new ClaudeCodeRunner({ spawnFn });
    const session = await runner.initialize("/tmp/workspace", makeTask());

    const events: AgentEvent[] = [];
    const gen = runner.run(session, "Do task");

    // Get initial log event
    const first = await gen.next();
    if (!first.done) events.push(first.value);

    // Close with exit code 0
    mock.close(0);

    for await (const event of { [Symbol.asyncIterator]: () => gen }) {
      events.push(event);
    }

    // Check status-change event
    const statusEvents = events.filter((e) => e.type === "status-change");
    expect(statusEvents.length).toBe(1);
    expect(statusEvents[0].payload.status).toBe("completed");

    // Also verify via getStatus
    const status = await runner.getStatus(session);
    expect(status).toBe("completed");
  });

  it("sets status to failed when CLI exits with non-zero code", async () => {
    const mock = createMockChildProcess();
    const spawnFn = vi.fn(() => mock.child) as unknown as SpawnFn;

    const runner = new ClaudeCodeRunner({ spawnFn });
    const session = await runner.initialize("/tmp/workspace", makeTask());

    const events: AgentEvent[] = [];
    const gen = runner.run(session, "Do task");

    // Get initial log event
    const first = await gen.next();
    if (!first.done) events.push(first.value);

    // Close with non-zero exit code
    mock.close(1);

    for await (const event of { [Symbol.asyncIterator]: () => gen }) {
      events.push(event);
    }

    // Check status-change event
    const statusEvents = events.filter((e) => e.type === "status-change");
    expect(statusEvents.length).toBe(1);
    expect(statusEvents[0].payload.status).toBe("failed");

    // Also verify via getStatus
    const status = await runner.getStatus(session);
    expect(status).toBe("failed");
  });

  it("cancel kills the process and sets status to failed", async () => {
    const mock = createMockChildProcess();
    const spawnFn = vi.fn(() => mock.child) as unknown as SpawnFn;

    const runner = new ClaudeCodeRunner({ spawnFn });
    const session = await runner.initialize("/tmp/workspace", makeTask());

    // Start the run (don't consume all events)
    const gen = runner.run(session, "Long running task");
    // Trigger spawn
    await gen.next();

    // Cancel the session
    await runner.cancel(session);

    // Verify status is failed
    const status = await runner.getStatus(session);
    expect(status).toBe("failed");

    // Verify kill was called on the mock child
    expect(mock.child.kill).toHaveBeenCalled();
  });

  it("tracks token usage from CLI output", async () => {
    const mock = createMockChildProcess();
    const spawnFn = vi.fn(() => mock.child) as unknown as SpawnFn;

    const runner = new ClaudeCodeRunner({ spawnFn });
    const session = await runner.initialize("/tmp/workspace", makeTask());

    const events: AgentEvent[] = [];
    const gen = runner.run(session, "Do task");

    // Get initial log event
    const first = await gen.next();
    if (!first.done) events.push(first.value);

    // Emit stdout with usage data
    mock.emitStdout(
      '{"content":"result","usage":{"input_tokens":150,"output_tokens":75}}\n',
    );

    // Close with success
    mock.close(0);

    for await (const event of { [Symbol.asyncIterator]: () => gen }) {
      events.push(event);
    }

    // Check token-usage event was yielded
    const usageEvents = events.filter((e) => e.type === "token-usage");
    expect(usageEvents.length).toBe(1);
    expect(usageEvents[0].payload).toEqual({
      input: 150,
      output: 75,
      total: 225,
    });

    // Verify cumulative usage via getTokenUsage
    const usage = await runner.getTokenUsage(session);
    expect(usage).toEqual({ input: 150, output: 75, total: 225 });
  });

  it("uses custom cliPath when provided", async () => {
    const mock = createMockChildProcess();
    const spawnFn = vi.fn(() => mock.child) as unknown as SpawnFn;

    const runner = new ClaudeCodeRunner({
      spawnFn,
      cliPath: "/usr/local/bin/claude-custom",
    });
    const session = await runner.initialize("/tmp/workspace", makeTask());

    const gen = runner.run(session, "test");
    await gen.next();

    const [cmd] = vi.mocked(spawnFn).mock.calls[0];
    expect(cmd).toBe("/usr/local/bin/claude-custom");

    // Cleanup
    mock.close(0);
    for await (const _ of { [Symbol.asyncIterator]: () => gen }) {
      // consume
    }
  });

  it("throws when running with an uninitialized session", async () => {
    const runner = new ClaudeCodeRunner();
    const fakeSession = {
      sessionId: "nonexistent",
      threadId: "t",
      turnId: "u",
      workspacePath: "/tmp",
      taskId: "fake",
    };

    await expect(async () => {
      for await (const _ of runner.run(fakeSession, "prompt")) {
        // consume
      }
    }).rejects.toThrow("Session not found");
  });

  it("throws when cancelling a completed session", async () => {
    const mock = createMockChildProcess();
    const spawnFn = vi.fn(() => mock.child) as unknown as SpawnFn;

    const runner = new ClaudeCodeRunner({ spawnFn });
    const session = await runner.initialize("/tmp/workspace", makeTask());

    const gen = runner.run(session, "task");
    await gen.next();
    mock.close(0);
    for await (const _ of { [Symbol.asyncIterator]: () => gen }) {
      // consume
    }

    expect(await runner.getStatus(session)).toBe("completed");
    await expect(runner.cancel(session)).rejects.toThrow("already completed");
  });

  it("returns failed status for unknown session", async () => {
    const runner = new ClaudeCodeRunner();
    const fakeSession = {
      sessionId: "unknown",
      threadId: "t",
      turnId: "u",
      workspacePath: "/tmp",
      taskId: "fake",
    };

    const status = await runner.getStatus(fakeSession);
    expect(status).toBe("failed");
  });

  it("returns zero token usage for unknown session", async () => {
    const runner = new ClaudeCodeRunner();
    const fakeSession = {
      sessionId: "unknown",
      threadId: "t",
      turnId: "u",
      workspacePath: "/tmp",
      taskId: "fake",
    };

    const usage = await runner.getTokenUsage(fakeSession);
    expect(usage).toEqual({ input: 0, output: 0, total: 0 });
  });

  it("handles non-JSON stdout lines as raw log output", async () => {
    const mock = createMockChildProcess();
    const spawnFn = vi.fn(() => mock.child) as unknown as SpawnFn;

    const runner = new ClaudeCodeRunner({ spawnFn });
    const session = await runner.initialize("/tmp/workspace", makeTask());

    const events: AgentEvent[] = [];
    const gen = runner.run(session, "task");

    const first = await gen.next();
    if (!first.done) events.push(first.value);

    // Emit non-JSON output
    mock.emitStdout("plain text output\n");
    mock.close(0);

    for await (const event of { [Symbol.asyncIterator]: () => gen }) {
      events.push(event);
    }

    const logMessages = events
      .filter((e) => e.type === "log")
      .map((e) => e.payload.message);
    expect(logMessages).toContain("plain text output");
  });
});
