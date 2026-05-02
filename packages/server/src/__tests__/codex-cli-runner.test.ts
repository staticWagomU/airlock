import { EventEmitter } from "node:events";
import type { Writable } from "node:stream";
import type { AgentEvent, TaskMarkdown } from "@airlock/shared";
import { describe, expect, it, vi } from "vitest";
import type { SpawnFn } from "../cli-process.js";
import { CodexCliRunner } from "../codex-cli-runner.js";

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

function createMockChildProcess() {
  const childEmitter = new EventEmitter();
  const stdoutEmitter = new EventEmitter();
  const stderrEmitter = new EventEmitter();
  const stdinMock = {
    write: vi.fn(),
    end: vi.fn(),
  };
  const child = Object.assign(childEmitter, {
    stdout: stdoutEmitter,
    stderr: stderrEmitter,
    stdin: stdinMock as unknown as Writable,
    pid: 12345,
    kill: vi.fn((signal?: string) => {
      process.nextTick(() => {
        childEmitter.emit("close", null, signal ?? "SIGTERM");
      });
      return true;
    }),
  });

  return {
    child: child as unknown as ReturnType<SpawnFn>,
    stdinMock,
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

describe("CodexCliRunner", () => {
  it("spawns codex exec --json and sends the prompt via stdin", async () => {
    const mock = createMockChildProcess();
    const spawnFn = vi.fn(() => mock.child) as unknown as SpawnFn;
    const runner = new CodexCliRunner({ spawnFn });
    const session = await runner.initialize("/tmp/workspace", makeTask());

    const gen = runner.run(session, "Fix the bug");
    const firstResult = await gen.next();
    expect(firstResult.done).toBe(false);

    expect(spawnFn).toHaveBeenCalledTimes(1);
    const [cmd, args, opts] = vi.mocked(spawnFn).mock.calls[0];
    expect(cmd).toBe("codex");
    expect(args).toEqual(["exec", "--json"]);
    expect(opts.cwd).toBe("/tmp/workspace");
    expect(mock.stdinMock.write).toHaveBeenCalledWith("Fix the bug\n");
    expect(mock.stdinMock.end).toHaveBeenCalledTimes(1);

    mock.close(0);
    for await (const _ of { [Symbol.asyncIterator]: () => gen }) {
      // drain
    }
  });

  it("appends configured extra args after exec --json", async () => {
    const mock = createMockChildProcess();
    const spawnFn = vi.fn(() => mock.child) as unknown as SpawnFn;
    const runner = new CodexCliRunner({
      spawnFn,
      cliPath: "/usr/local/bin/codex",
      extraArgs: ["--sandbox", "workspace-write"],
    });
    const session = await runner.initialize("/tmp/workspace", makeTask());

    const gen = runner.run(session, "Do work");
    await gen.next();

    const [cmd, args] = vi.mocked(spawnFn).mock.calls[0];
    expect(cmd).toBe("/usr/local/bin/codex");
    expect(args).toEqual(["exec", "--json", "--sandbox", "workspace-write"]);

    mock.close(0);
    for await (const _ of { [Symbol.asyncIterator]: () => gen }) {
      // drain
    }
  });

  it("yields parsed JSON log messages from stdout", async () => {
    const mock = createMockChildProcess();
    const spawnFn = vi.fn(() => mock.child) as unknown as SpawnFn;
    const runner = new CodexCliRunner({ spawnFn });
    const session = await runner.initialize("/tmp/workspace", makeTask());
    const events: AgentEvent[] = [];
    const gen = runner.run(session, "Do work");

    const first = await gen.next();
    if (!first.done) events.push(first.value);
    mock.emitStdout('{"message":"Hello from codex"}\n');
    mock.close(0);

    for await (const event of { [Symbol.asyncIterator]: () => gen }) {
      events.push(event);
    }

    const logEvents = events.filter((event) => event.type === "log");
    expect(logEvents[0].payload.message).toContain("[codex-cli] Starting CLI");
    expect(logEvents[1].payload.message).toBe("Hello from codex");
    expect(await runner.getStatus(session)).toBe("completed");
  });

  it("sets status to failed when codex exits non-zero", async () => {
    const mock = createMockChildProcess();
    const spawnFn = vi.fn(() => mock.child) as unknown as SpawnFn;
    const runner = new CodexCliRunner({ spawnFn });
    const session = await runner.initialize("/tmp/workspace", makeTask());
    const events: AgentEvent[] = [];
    const gen = runner.run(session, "Do work");

    const first = await gen.next();
    if (!first.done) events.push(first.value);
    mock.close(1);

    for await (const event of { [Symbol.asyncIterator]: () => gen }) {
      events.push(event);
    }

    const statusEvents = events.filter(
      (event) => event.type === "status-change",
    );
    expect(statusEvents[0].payload.status).toBe("failed");
    expect(await runner.getStatus(session)).toBe("failed");
  });
});
