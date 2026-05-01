import { EventEmitter } from "node:events";
import { PassThrough, Writable } from "node:stream";
import { describe, expect, it } from "vitest";
import type { SpawnFn } from "../cli-process.js";
import {
  buildSshCommandInvocation,
  quotePosixShellArg,
  renderRemoteCommand,
  SshCommandRunner,
} from "../ssh-command-runner.js";

const host = {
  id: "mac-mini",
  host: "mac-mini.local",
  user: "airlock",
  port: 22,
  workspaceRoot: "/Users/airlock/workspaces",
  maxConcurrentRuns: 2,
  allowedBoundaries: ["private"] as const,
};

describe("ssh command runner", () => {
  it("builds ssh argv without local shell concatenation", () => {
    const invocation = buildSshCommandInvocation({
      args: ["status", "--short"],
      command: "git",
      host,
    });

    expect(invocation.command).toBe("ssh");
    expect(invocation.args).toEqual([
      "-p",
      "22",
      "-o",
      "StrictHostKeyChecking=yes",
      "-o",
      "BatchMode=yes",
      "airlock@mac-mini.local",
      "'git' 'status' '--short'",
    ]);
  });

  it("quotes issue-derived strings before sending them to the remote shell", () => {
    const remote = renderRemoteCommand("git", [
      "checkout",
      "feature/x; rm -rf /",
      "quote'branch",
    ]);

    expect(remote).toBe(
      "'git' 'checkout' 'feature/x; rm -rf /' 'quote'\\''branch'",
    );
  });

  it("quotes empty strings safely", () => {
    expect(quotePosixShellArg("")).toBe("''");
  });

  it("supports identity file and known_hosts policy", () => {
    const invocation = buildSshCommandInvocation({
      command: "pwd",
      host: { ...host, identityFile: "~/.ssh/id_ed25519", port: 2222 },
      knownHosts: {
        knownHostsFile: "/tmp/known_hosts",
        mode: "accept-new",
      },
    });

    expect(invocation.args).toContain("StrictHostKeyChecking=accept-new");
    expect(invocation.args).toContain("UserKnownHostsFile=/tmp/known_hosts");
    expect(invocation.args).toContain("-i");
    expect(invocation.args).toContain("~/.ssh/id_ed25519");
    expect(invocation.args).toContain("2222");
  });

  it("returns structured stdout, stderr, and exit code", async () => {
    const runner = new SshCommandRunner({
      spawnFn: createSpawn({
        close: { code: 7, signal: null },
        stderr: "remote stderr",
        stdout: "remote stdout",
      }),
    });

    const result = await runner.run({ command: "git", host });

    expect(result).toMatchObject({
      cancelled: false,
      exitCode: 7,
      signal: null,
      stderr: "remote stderr",
      stdout: "remote stdout",
      timedOut: false,
    });
  });

  it("marks timeout results when the child is killed by SIGKILL", async () => {
    const runner = new SshCommandRunner({
      spawnFn: createSpawn({ closeOnKillOnly: true }),
    });

    const result = await runner.run({
      command: "sleep",
      host,
      timeoutMs: 1,
    });

    expect(result.timedOut).toBe(true);
    expect(result.signal).toBe("SIGKILL");
  });

  it("supports cancellation through AbortSignal", async () => {
    const controller = new AbortController();
    const runner = new SshCommandRunner({
      spawnFn: createSpawn({ closeOnKillOnly: true }),
    });

    const running = runner.run({
      command: "sleep",
      host,
      signal: controller.signal,
    });
    controller.abort();

    const result = await running;
    expect(result.cancelled).toBe(true);
    expect(result.signal).toBe("SIGTERM");
  });
});

function createSpawn(options: {
  stdout?: string;
  stderr?: string;
  close?: { code: number | null; signal: string | null };
  closeOnKillOnly?: boolean;
}): SpawnFn {
  return () => {
    const child = new EventEmitter() as EventEmitter & {
      kill: (signal?: NodeJS.Signals | string) => boolean;
      pid: number;
      stdin: Writable;
      stdout: PassThrough;
      stderr: PassThrough;
    };
    child.pid = 123;
    child.stdin = new Writable({
      write(_chunk, _encoding, callback) {
        callback();
      },
    });
    child.stdout = new PassThrough();
    child.stderr = new PassThrough();
    child.kill = (signal = "SIGTERM") => {
      queueMicrotask(() => child.emit("close", null, signal));
      return true;
    };

    if (!options.closeOnKillOnly) {
      queueMicrotask(() => {
        if (options.stdout) child.stdout.write(options.stdout);
        if (options.stderr) child.stderr.write(options.stderr);
        child.stdout.end();
        child.stderr.end();
        const close = options.close ?? { code: 0, signal: null };
        child.emit("close", close.code, close.signal);
      });
    }

    return child as ReturnType<SpawnFn>;
  };
}
