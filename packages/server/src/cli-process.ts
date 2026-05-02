import { spawn } from "node:child_process";
import { EventEmitter } from "node:events";

/**
 * Options for spawning a CLI subprocess.
 */
export interface CliProcessOptions {
  /** The command to execute (e.g., "claude", "codex") */
  command: string;
  /** Arguments to pass to the command */
  args: string[];
  /** Working directory for the subprocess */
  cwd: string;
  /** Additional environment variables (merged with process.env) */
  env?: Record<string, string>;
  /** Timeout in milliseconds; process is killed if exceeded */
  timeoutMs?: number;
}

/**
 * An output event from a CLI subprocess stream.
 */
export interface CliOutputEvent {
  /** Which stdio stream produced this output */
  stream: "stdout" | "stderr";
  /** The output data as a string */
  data: string;
  /** ISO 8601 timestamp when the output was received */
  timestamp: string;
}

/**
 * The result of a CLI subprocess after it exits.
 */
export interface CliExitResult {
  /** Exit code, or null if the process was killed by a signal */
  code: number | null;
  /** Signal that killed the process, or null if it exited normally */
  signal: string | null;
}

/**
 * A running CLI subprocess with streaming output support.
 */
export interface CliProcess {
  /** The OS process ID, or undefined if not yet spawned */
  readonly pid: number | undefined;
  /** Whether the process is still running */
  readonly running: boolean;

  /** Stream output events as an async iterable (supports backpressure) */
  output(): AsyncIterableIterator<CliOutputEvent>;

  /** Send data to the process's stdin */
  write(data: string): void;

  /** Close the process's stdin */
  endInput(): void;

  /** Kill the process with the given signal (default: SIGTERM) */
  kill(signal?: string): void;

  /** Wait for the process to exit and return the exit result */
  waitForExit(): Promise<CliExitResult>;
}

/**
 * The type returned by child_process.spawn, inferred to avoid
 * conflicts between multiple @types/node versions.
 */
type SpawnReturn = ReturnType<typeof spawn>;

/**
 * Factory type for the spawn function, enabling dependency injection in tests.
 */
export type SpawnFn = (
  command: string,
  args: string[],
  options: {
    cwd: string;
    env: NodeJS.ProcessEnv;
    stdio: ["pipe", "pipe", "pipe"];
  },
) => SpawnReturn;

/**
 * Spawn a CLI subprocess with streaming output and lifecycle management.
 *
 * @param options - Configuration for the subprocess
 * @param spawnFn - Optional spawn function for dependency injection (defaults to child_process.spawn)
 * @returns A CliProcess handle for interacting with the subprocess
 */
export function spawnCliProcess(
  options: CliProcessOptions,
  spawnFn: SpawnFn = spawn,
): CliProcess {
  const env: NodeJS.ProcessEnv = {
    ...process.env,
    ...options.env,
  };

  const child = spawnFn(options.command, options.args, {
    cwd: options.cwd,
    env,
    stdio: ["pipe", "pipe", "pipe"],
  });

  let isRunning = true;
  let exitResult: CliExitResult | null = null;
  let exitResolve: ((result: CliExitResult) => void) | null = null;
  let timeoutId: ReturnType<typeof setTimeout> | null = null;

  // Buffer for output events consumed by the async generator
  const outputBuffer: CliOutputEvent[] = [];
  let outputResolve: (() => void) | null = null;
  let outputDone = false;

  const pushOutput = (event: CliOutputEvent): void => {
    outputBuffer.push(event);
    if (outputResolve) {
      const resolve = outputResolve;
      outputResolve = null;
      resolve();
    }
  };

  const finishOutput = (): void => {
    outputDone = true;
    if (outputResolve) {
      const resolve = outputResolve;
      outputResolve = null;
      resolve();
    }
  };

  // Set up timeout if specified
  if (options.timeoutMs !== undefined && options.timeoutMs > 0) {
    timeoutId = setTimeout(() => {
      if (isRunning) {
        child.kill("SIGKILL");
      }
    }, options.timeoutMs);
  }

  // Use EventEmitter.prototype.on to bind events on the child process.
  // This avoids a type resolution issue caused by conflicting @types/node
  // versions (v20 and v25) in the monorepo, where ChildProcess.on() becomes
  // invisible to the type checker despite being available at runtime.
  const emitterOn = EventEmitter.prototype.on;

  // Collect stdout
  if (child.stdout) {
    child.stdout.on("data", (chunk: Buffer) => {
      pushOutput({
        stream: "stdout",
        data: chunk.toString("utf-8"),
        timestamp: new Date().toISOString(),
      });
    });
  }

  // Collect stderr
  if (child.stderr) {
    child.stderr.on("data", (chunk: Buffer) => {
      pushOutput({
        stream: "stderr",
        data: chunk.toString("utf-8"),
        timestamp: new Date().toISOString(),
      });
    });
  }

  // Handle process exit
  emitterOn.call(
    child,
    "close",
    (code: number | null, signal: string | null) => {
      isRunning = false;
      if (timeoutId) {
        clearTimeout(timeoutId);
        timeoutId = null;
      }

      exitResult = { code, signal };
      finishOutput();

      if (exitResolve) {
        exitResolve(exitResult);
      }
    },
  );

  // Handle spawn errors (e.g., command not found)
  emitterOn.call(child, "error", (_err: Error) => {
    isRunning = false;
    if (timeoutId) {
      clearTimeout(timeoutId);
      timeoutId = null;
    }

    if (!exitResult) {
      exitResult = { code: null, signal: null };
      finishOutput();
      if (exitResolve) {
        exitResolve(exitResult);
      }
    }
  });

  const cliProcess: CliProcess = {
    get pid(): number | undefined {
      return child.pid;
    },

    get running(): boolean {
      return isRunning;
    },

    async *output(): AsyncIterableIterator<CliOutputEvent> {
      while (true) {
        // Drain buffered events
        while (outputBuffer.length > 0) {
          const event = outputBuffer.shift();
          if (event) {
            yield event;
          }
        }

        // If the process has finished and buffer is empty, we're done
        if (outputDone && outputBuffer.length === 0) {
          return;
        }

        // Wait for more output or process exit
        await new Promise<void>((resolve) => {
          outputResolve = resolve;
        });
      }
    },

    write(data: string): void {
      if (!isRunning) {
        throw new Error("Cannot write to a process that is not running");
      }
      if (child.stdin) {
        child.stdin.write(data);
      }
    },

    endInput(): void {
      if (child.stdin) {
        child.stdin.end();
      }
    },

    kill(signal = "SIGTERM"): void {
      if (isRunning) {
        child.kill(signal as NodeJS.Signals);
      }
    },

    waitForExit(): Promise<CliExitResult> {
      if (exitResult) {
        return Promise.resolve(exitResult);
      }
      return new Promise<CliExitResult>((resolve) => {
        exitResolve = resolve;
      });
    },
  };

  return cliProcess;
}
