import { describe, expect, it } from "vitest";
import { InMemoryAmbientStore } from "../ambient-store.js";
import { ingestConnectorRecords } from "../ambient-connector-ingest-service.js";

describe("ambient-connector-ingest-service", () => {
  it("ingests read-only connector records into ambient tasks", async () => {
    const store = new InMemoryAmbientStore();
    const result = await ingestConnectorRecords({
      store,
      records: [
        {
          id: "slack-1",
          kind: "slack",
          accountId: "work-slack-primary",
          capturedAt: "2026-04-03T00:00:00Z",
          title: "Reply needed",
          text: "Reply draft needed for deployment thread",
          sourceRef: "slack://work-slack-primary/thread-1",
        },
      ],
    });

    expect(result.taskIds).toHaveLength(1);
    const task = store.getTask(result.taskIds[0]!);
    expect(task?.boundary).toBe("work");
    expect(task?.source.kind).toBe("slack");
    expect(task?.memoryRefs.shortTerm.length).toBeGreaterThan(0);
  });
});
