import { describe, expect, it } from "vitest";
import { ProgressFanout } from "../progress-fanout.js";
import type { ProgressEvent, ProgressSink } from "../progress-sink.js";

const event: ProgressEvent = {
  emittedAt: "2026-05-01T03:34:00.000Z",
  executorKind: "ssh-pc",
  runId: "run_1",
  taskId: "task_1",
  type: "runStarted",
};

describe("ProgressFanout", () => {
  it("emits to all sinks in fail-fast mode", async () => {
    const seen: ProgressEvent[] = [];
    const fanout = new ProgressFanout([
      recordingSink(seen),
      recordingSink(seen),
    ]);

    await fanout.emit(event);

    expect(seen).toEqual([event, event]);
  });

  it("stops at the first failed sink in fail-fast mode", async () => {
    const seen: ProgressEvent[] = [];
    const fanout = new ProgressFanout([failingSink(), recordingSink(seen)]);

    await expect(fanout.emit(event)).rejects.toThrow("sink failed");
    expect(seen).toHaveLength(0);
  });

  it("continues after sink failure in best-effort mode", async () => {
    const seen: ProgressEvent[] = [];
    const errors: number[] = [];
    const fanout = new ProgressFanout([failingSink(), recordingSink(seen)], {
      failurePolicy: "best-effort",
      onError: ({ sinkIndex }) => {
        errors.push(sinkIndex);
      },
    });

    await fanout.emit(event);

    expect(seen).toEqual([event]);
    expect(errors).toEqual([0]);
  });
});

function recordingSink(seen: ProgressEvent[]): ProgressSink {
  return {
    async emit(next: ProgressEvent) {
      seen.push(next);
    },
  };
}

function failingSink(): ProgressSink {
  return {
    async emit() {
      throw new Error("sink failed");
    },
  };
}
