import type {
  LongTermMemoryEntry,
  ShortTermMemoryEntry,
} from "@symphony/shared";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { AmbientMemoryViewer } from "../AmbientMemoryViewer.js";

afterEach(cleanup);

function createShortTermEntry(
  overrides: Partial<ShortTermMemoryEntry> = {},
): ShortTermMemoryEntry {
  return {
    id: "stm-1",
    boundary: "work",
    kind: "task_context",
    content: "Recent reply context",
    sourceRefs: [],
    createdAt: "2026-01-01T00:00:00Z",
    updatedAt: "2026-01-01T00:00:00Z",
    expiresAt: "2026-01-02T00:00:00Z",
    ...overrides,
  };
}

function createLongTermEntry(
  overrides: Partial<LongTermMemoryEntry> = {},
): LongTermMemoryEntry {
  return {
    id: "ltm-1",
    boundary: "work",
    kind: "project_fact",
    fact: "repo uses pnpm",
    sourceRefs: [],
    observedCount: 1,
    promotedFrom: [],
    createdAt: "2026-01-01T00:00:00Z",
    updatedAt: "2026-01-01T00:00:00Z",
    ...overrides,
  };
}

describe("AmbientMemoryViewer", () => {
  it("renders short-term entries", () => {
    render(
      <AmbientMemoryViewer
        selectedBoundary="work"
        selectedTier="short_term"
        shortTermEntries={[createShortTermEntry()]}
        longTermEntries={[]}
        onBoundaryChange={() => {}}
        onTierChange={() => {}}
      />,
    );

    expect(screen.getByText("Recent reply context")).toBeDefined();
  });

  it("renders long-term entries", () => {
    render(
      <AmbientMemoryViewer
        selectedBoundary="work"
        selectedTier="long_term"
        shortTermEntries={[]}
        longTermEntries={[createLongTermEntry()]}
        onBoundaryChange={() => {}}
        onTierChange={() => {}}
      />,
    );

    expect(screen.getByText("repo uses pnpm")).toBeDefined();
  });

  it("calls tier and boundary handlers", () => {
    const onBoundaryChange = vi.fn();
    const onTierChange = vi.fn();

    render(
      <AmbientMemoryViewer
        selectedBoundary="work"
        selectedTier="short_term"
        shortTermEntries={[]}
        longTermEntries={[]}
        onBoundaryChange={onBoundaryChange}
        onTierChange={onTierChange}
      />,
    );

    fireEvent.click(screen.getByText("Private"));
    fireEvent.click(screen.getByText("Long Term"));

    expect(onBoundaryChange).toHaveBeenCalledWith("private");
    expect(onTierChange).toHaveBeenCalledWith("long_term");
  });
});
