import type { InboxEntry } from "@symphony/shared";
import { describe, expect, it } from "vitest";
import { TriageEngine } from "../triage-engine.js";

describe("TriageEngine", () => {
  const engine = new TriageEngine();

  it("should return high confidence AI suggestion for @ai tagged entries", async () => {
    const entry: InboxEntry = {
      description: "Fix the bug",
      mode: "ai",
      repo: "my-app",
      raw: "Fix the bug @repo:my-app @ai",
    };

    const result = await engine.analyze(entry);
    expect(result.suggestion).toBe("ai");
    expect(result.confidence).toBe("high");
    expect(result.reason).toBe("Explicit @ai tag");
    expect(result.entry).toBe(entry);
  });

  it("should return high confidence human suggestion for @human tagged entries", async () => {
    const entry: InboxEntry = {
      description: "Review the design",
      mode: "human",
      raw: "Review the design @human",
    };

    const result = await engine.analyze(entry);
    expect(result.suggestion).toBe("human");
    expect(result.confidence).toBe("high");
    expect(result.reason).toBe("Explicit @human tag");
  });

  it("should return medium confidence AI suggestion for entries with repo", async () => {
    const entry: InboxEntry = {
      description: "Add tests",
      repo: "backend",
      raw: "Add tests @repo:backend",
    };

    const result = await engine.analyze(entry);
    expect(result.suggestion).toBe("ai");
    expect(result.confidence).toBe("medium");
    expect(result.reason).toBe("Has specific repo target");
  });

  it("should return low confidence human suggestion for unclear entries", async () => {
    const entry: InboxEntry = {
      description: "Do something",
      raw: "Do something",
    };

    const result = await engine.analyze(entry);
    expect(result.suggestion).toBe("human");
    expect(result.confidence).toBe("low");
    expect(result.reason).toBe("Unclear task, human review recommended");
  });

  it("should prioritize @ai mode over repo presence", async () => {
    const entry: InboxEntry = {
      description: "Fix it",
      mode: "ai",
      repo: "my-repo",
      raw: "Fix it @repo:my-repo @ai",
    };

    const result = await engine.analyze(entry);
    expect(result.suggestion).toBe("ai");
    expect(result.confidence).toBe("high");
  });
});
