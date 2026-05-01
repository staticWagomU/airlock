import type { SshPcExecutorHostConfig } from "@airlock/shared";
import {
  type CliExitResult,
  type CliOutputEvent,
  type SpawnFn,
  spawnCliProcess,
} from "./cli-process.js";

export type SshKnownHostsPolicy =
  | { mode: "strict"; knownHostsFile?: string }
  | { mode: "accept-new"; knownHostsFile?: string };

export type SshCommandRequest = {
  host: SshPcExecutorHostConfig;
  command: string;
  args?: string[];
  cwd?: string;
  timeoutMs?: number;
  signal?: AbortSignal;
  knownHosts?: SshKnownHostsPolicy;
};

export type SshCommandResult = {
  stdout: string;
  stderr: string;
  exitCode: number | null;
  signal: string | null;
  timedOut: boolean;
  cancelled: boolean;
};

export type SshCommandInvocation = {
  command: string;
  args: string[];
};

export type SshCommandRunnerOptions = {
  sshCommand?: string;
  spawnFn?: SpawnFn;
};

export class SshCommandRunner {
  private readonly sshCommand: string;
  private readonly spawnFn?: SpawnFn;

  constructor(options: SshCommandRunnerOptions = {}) {
    this.sshCommand = options.sshCommand ?? "ssh";
    this.spawnFn = options.spawnFn;
  }

  async run(request: SshCommandRequest): Promise<SshCommandResult> {
    const invocation = buildSshCommandInvocation(request, this.sshCommand);
    const proc = spawnCliProcess(
      {
        args: invocation.args,
        command: invocation.command,
        cwd: request.cwd ?? process.cwd(),
        timeoutMs: request.timeoutMs,
      },
      this.spawnFn,
    );

    let cancelled = false;
    const abort = (): void => {
      cancelled = true;
      proc.kill("SIGTERM");
    };
    request.signal?.addEventListener("abort", abort, { once: true });

    const output: CliOutputEvent[] = [];
    try {
      const drain = (async (): Promise<void> => {
        for await (const event of proc.output()) {
          output.push(event);
        }
      })();
      const exit = await proc.waitForExit();
      await drain;
      return toSshCommandResult(output, exit, request.timeoutMs, cancelled);
    } finally {
      request.signal?.removeEventListener("abort", abort);
    }
  }
}

export function buildSshCommandInvocation(
  request: SshCommandRequest,
  sshCommand = "ssh",
): SshCommandInvocation {
  const knownHosts = request.knownHosts ?? { mode: "strict" };
  const args = [
    "-p",
    String(request.host.port),
    "-o",
    `StrictHostKeyChecking=${knownHosts.mode === "strict" ? "yes" : "accept-new"}`,
    "-o",
    "BatchMode=yes",
  ];

  if (knownHosts.knownHostsFile) {
    args.push("-o", `UserKnownHostsFile=${knownHosts.knownHostsFile}`);
  }
  if (request.host.identityFile) {
    args.push("-i", request.host.identityFile);
  }

  args.push(`${request.host.user}@${request.host.host}`);
  args.push(renderRemoteCommand(request.command, request.args ?? []));
  return { args, command: sshCommand };
}

export function renderRemoteCommand(command: string, args: string[]): string {
  return [command, ...args].map(quotePosixShellArg).join(" ");
}

export function quotePosixShellArg(value: string): string {
  if (value.length === 0) return "''";
  return `'${value.replace(/'/g, `'\\''`)}'`;
}

function toSshCommandResult(
  output: CliOutputEvent[],
  exit: CliExitResult,
  timeoutMs: number | undefined,
  cancelled: boolean,
): SshCommandResult {
  return {
    cancelled,
    exitCode: exit.code,
    signal: exit.signal,
    stderr: output
      .filter((event) => event.stream === "stderr")
      .map((event) => event.data)
      .join(""),
    stdout: output
      .filter((event) => event.stream === "stdout")
      .map((event) => event.data)
      .join(""),
    timedOut: timeoutMs !== undefined && exit.signal === "SIGKILL",
  };
}
