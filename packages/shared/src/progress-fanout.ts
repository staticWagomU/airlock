import type { ProgressEvent, ProgressSink } from "./progress-sink.js";

export type ProgressFanoutFailurePolicy = "fail-fast" | "best-effort";

export type ProgressFanoutError = {
  sinkIndex: number;
  error: unknown;
  event: ProgressEvent;
};

export type ProgressFanoutOptions = {
  failurePolicy?: ProgressFanoutFailurePolicy;
  onError?: (error: ProgressFanoutError) => void | Promise<void>;
};

export class ProgressFanout implements ProgressSink {
  private readonly sinks: ProgressSink[];
  private readonly failurePolicy: ProgressFanoutFailurePolicy;
  private readonly onError?: ProgressFanoutOptions["onError"];

  constructor(sinks: ProgressSink[], options: ProgressFanoutOptions = {}) {
    this.sinks = [...sinks];
    this.failurePolicy = options.failurePolicy ?? "fail-fast";
    this.onError = options.onError;
  }

  async emit(event: ProgressEvent): Promise<void> {
    if (this.failurePolicy === "fail-fast") {
      for (const sink of this.sinks) {
        await sink.emit(event);
      }
      return;
    }

    await Promise.all(
      this.sinks.map(async (sink, sinkIndex) => {
        try {
          await sink.emit(event);
        } catch (error) {
          await this.onError?.({ error, event, sinkIndex });
        }
      }),
    );
  }
}
