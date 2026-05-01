import type {
  Boundary,
  ProgressEvent,
  ProgressEventStore,
  ProgressSink,
} from "@airlock/shared";

export class ProgressEventStoreSink implements ProgressSink {
  constructor(
    private readonly boundary: Boundary,
    private readonly store: ProgressEventStore,
  ) {}

  async emit(event: ProgressEvent): Promise<void> {
    await this.store.append(this.boundary, event);
  }
}
