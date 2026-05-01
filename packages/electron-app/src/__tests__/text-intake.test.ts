import { describe, expect, it } from "vitest";
import {
  createAmbientTaskFromText,
  inferBoundaryFromText,
  ingestCaptureText,
  splitCaptureText,
} from "../text-intake.js";

describe("text-intake", () => {
  it("splits multiline text capture", () => {
    expect(splitCaptureText("one\n\ntwo \n three")).toEqual([
      "one",
      "two",
      "three",
    ]);
  });

  it("infers boundary from tags", () => {
    expect(inferBoundaryFromText("follow up @work")).toBe("work");
    expect(inferBoundaryFromText("buy milk @private")).toBe("private");
    expect(inferBoundaryFromText("unclear @ambiguous")).toBe("ambiguous");
    expect(inferBoundaryFromText("plain text")).toBeNull();
  });

  it("creates ambient task from text", () => {
    const task = createAmbientTaskFromText("Reply to thread @work", {
      boundary: "work",
      sourceIdPrefix: "test",
      capturedAt: "2026-04-03T00:00:00Z",
    });

    expect(task.boundary).toBe("work");
    expect(task.original.text).toBe("Reply to thread");
    expect(task.source.sourceId.startsWith("test:")).toBe(true);
  });

  it("maps harness text tags to harness task kind", () => {
    const task = createAmbientTaskFromText("Improve Airlock @harness @work", {
      boundary: "work",
      sourceIdPrefix: "test",
      capturedAt: "2026-04-03T00:00:00Z",
    });

    expect(task.kind).toBe("harness");
    expect(task.original.text).toBe("Improve Airlock");
  });

  it("ingests multiline capture with inferred boundaries", () => {
    const tasks = ingestCaptureText(
      "Reply to team @work\nBuy groceries @private",
      {
        boundary: "ambiguous",
        sourceIdPrefix: "capture",
        capturedAt: "2026-04-03T00:00:00Z",
      },
    );

    expect(tasks).toHaveLength(2);
    expect(tasks[0]?.boundary).toBe("work");
    expect(tasks[1]?.boundary).toBe("private");
  });
});
