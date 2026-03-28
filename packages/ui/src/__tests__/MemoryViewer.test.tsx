import type { MemoryEntry } from "@symphony/shared";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { MemoryViewer } from "../MemoryViewer.js";

afterEach(cleanup);

function createMemoryEntry(overrides: Partial<MemoryEntry> = {}): MemoryEntry {
  return {
    key: "test-key",
    value: "test-value",
    createdAt: 1704067200000,
    updatedAt: 1704067200000,
    ...overrides,
  };
}

describe("MemoryViewer", () => {
  it("shows empty message when no entries", () => {
    render(<MemoryViewer entries={[]} />);
    expect(screen.getByText("メモリは空です")).toBeDefined();
  });

  it("renders memory entries in a table", () => {
    const entries = [
      createMemoryEntry({ key: "key-1", value: "value-1" }),
      createMemoryEntry({ key: "key-2", value: "value-2" }),
    ];
    render(<MemoryViewer entries={entries} />);
    expect(screen.getByText("key-1")).toBeDefined();
    expect(screen.getByText("key-2")).toBeDefined();
    expect(screen.getByText("value-1")).toBeDefined();
    expect(screen.getByText("value-2")).toBeDefined();
  });

  it("truncates long values", () => {
    const longValue = "B".repeat(100);
    const entry = createMemoryEntry({ value: longValue });
    render(<MemoryViewer entries={[entry]} />);
    const expected = `${"B".repeat(60)}...`;
    expect(screen.getByText(expected)).toBeDefined();
  });

  it("displays repo when present", () => {
    const entry = createMemoryEntry({ repo: "my-repo" });
    render(<MemoryViewer entries={[entry]} />);
    expect(screen.getByText("my-repo")).toBeDefined();
  });

  it("displays dash when repo is absent", () => {
    const entry = createMemoryEntry({ repo: undefined });
    render(<MemoryViewer entries={[entry]} />);
    // The first "-" for repo, others may exist for tags
    const dashes = screen.getAllByText("-");
    expect(dashes.length).toBeGreaterThanOrEqual(1);
  });

  it("displays tags as badges", () => {
    const entry = createMemoryEntry({ tags: ["important", "config"] });
    render(<MemoryViewer entries={[entry]} />);
    expect(screen.getByText("important")).toBeDefined();
    expect(screen.getByText("config")).toBeDefined();
  });

  it("shows entry count", () => {
    const entries = [
      createMemoryEntry({ key: "k1" }),
      createMemoryEntry({ key: "k2" }),
      createMemoryEntry({ key: "k3" }),
    ];
    render(<MemoryViewer entries={entries} />);
    expect(screen.getByText("3件")).toBeDefined();
  });

  it("renders delete button when onDelete is provided", () => {
    const onDelete = vi.fn();
    const entry = createMemoryEntry({ key: "delete-me" });
    render(<MemoryViewer entries={[entry]} onDelete={onDelete} />);

    const deleteBtn = screen.getByText("削除");
    expect(deleteBtn).toBeDefined();

    fireEvent.click(deleteBtn);
    expect(onDelete).toHaveBeenCalledWith("delete-me");
  });

  it("does not render delete button when onDelete is not provided", () => {
    const entry = createMemoryEntry();
    render(<MemoryViewer entries={[entry]} />);
    expect(screen.queryByText("削除")).toBeNull();
  });

  it("renders table headers", () => {
    const entry = createMemoryEntry();
    render(<MemoryViewer entries={[entry]} />);
    expect(screen.getByText("Key")).toBeDefined();
    expect(screen.getByText("Value")).toBeDefined();
    expect(screen.getByText("Repo")).toBeDefined();
    expect(screen.getByText("Tags")).toBeDefined();
    expect(screen.getByText("更新日時")).toBeDefined();
  });
});
