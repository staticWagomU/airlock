import { describe, expect, it } from "vitest";
import {
  AmbientRouter,
  createAmbientIntakeEventFromInboxEntry,
  ingestAmbientTaskFromInboxEntry,
  ingestAmbientTaskFromIntakeEvent,
  ingestAmbientTasksFromText,
} from "../ambient-router.js";

describe("ambient-router", () => {
  it("routes explicit work tags to work boundary", () => {
    const { task, routing } = ingestAmbientTaskFromInboxEntry({
      description: "Reply to the release thread @work",
      raw: "Reply to the release thread @work",
    });

    expect(routing.boundary).toBe("work");
    expect(routing.confidence).toBe("high");
    expect(task.boundary).toBe("work");
    expect(task.state.approvalStatus).toBe("auto");
    expect(task.original.text).toBe("Reply to the release thread");
  });

  it("routes unclear text to ambiguous for safety", () => {
    const { task, routing } = ingestAmbientTaskFromInboxEntry({
      description: "Need to sort this out",
      raw: "Need to sort this out",
    });

    expect(routing.boundary).toBe("ambiguous");
    expect(task.boundary).toBe("ambiguous");
    expect(task.state.kind).toBe("awaiting_review");
    expect(task.state.approvalStatus).toBe("needs_review");
  });

  it("ingests multiple lines using a boundary hint when present", () => {
    const results = ingestAmbientTasksFromText("One\nTwo", {
      boundaryHint: "private",
    });

    expect(results).toHaveLength(2);
    expect(results.every((result) => result.task.boundary === "private")).toBe(
      true,
    );
  });

  it("maps text harness tags to harness task kind and strips the tag", () => {
    const { task } = ingestAmbientTaskFromInboxEntry({
      description: "Improve Airlock policy @harness @work",
      raw: "Improve Airlock policy @harness @work",
    });

    expect(task.kind).toBe("harness");
    expect(task.original.text).toBe("Improve Airlock policy");
  });

  it("uses explicit task kind hints for manual ingest", () => {
    const [result] = ingestAmbientTasksFromText("Improve Airlock itself", {
      boundaryHint: "private",
      taskKind: "harness",
    });

    expect(result?.task.kind).toBe("harness");
  });

  it("routes based on connector/account metadata when no explicit boundary exists", () => {
    const { task, routing } = ingestAmbientTaskFromInboxEntry(
      {
        description: "Read the latest thread",
        raw: "Read the latest thread",
      },
      {
        connector: "line_works",
        accountId: "work-line-works-primary",
      },
    );

    expect(routing.boundary).toBe("work");
    expect(task.source.kind).toBe("line_works");
  });

  it("creates and ingests explicit intake events", () => {
    const event = createAmbientIntakeEventFromInboxEntry(
      {
        description: "Plan trip",
        raw: "Plan trip @private",
      },
      {
        connector: "manual",
      },
    );

    const result = ingestAmbientTaskFromIntakeEvent(event);
    expect(result.task.boundary).toBe("private");
    expect(result.task.source.kind).toBe("manual");
  });

  it("exposes router abstraction for inbox entries and intake events", () => {
    const router = new AmbientRouter();
    const fromInbox = router.ingestInboxEntry({
      description: "Review work mail",
      raw: "Review work mail @work",
    });
    const fromEvent = router.ingestEvent({
      rawText: "Buy groceries @private",
      description: "Buy groceries @private",
      sourceKind: "manual",
      capturedAt: "2026-04-03T00:00:00Z",
    });

    expect(fromInbox.task.boundary).toBe("work");
    expect(fromEvent.task.boundary).toBe("private");
  });
});
