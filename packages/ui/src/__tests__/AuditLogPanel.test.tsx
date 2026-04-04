import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import { AuditLogPanel, type AuditLogEntry } from "../AuditLogPanel.js";

afterEach(cleanup);

function createEntry(
  overrides: Partial<AuditLogEntry> = {},
): AuditLogEntry {
  return {
    id: "log-1",
    taskId: "task-abcd1234-5678",
    action: "approve",
    boundary: "work",
    timestamp: "2026-04-04T10:30:00Z",
    ...overrides,
  };
}

describe("AuditLogPanel", () => {
  it("renders '実行監査ログ' header", () => {
    render(<AuditLogPanel entries={[]} />);
    expect(screen.getByText("実行監査ログ")).toBeDefined();
  });

  it("renders empty state message when no entries", () => {
    render(<AuditLogPanel entries={[]} />);
    expect(screen.getByText("監査ログなし")).toBeDefined();
  });

  it("renders entries with timestamp, action, taskId, and boundary", () => {
    const entries = [
      createEntry({
        id: "log-1",
        taskId: "task-abcd1234-5678",
        action: "approve",
        boundary: "work",
        timestamp: "2026-04-04T10:30:00Z",
      }),
    ];

    render(<AuditLogPanel entries={entries} />);

    // Timestamp is formatted as HH:MM:SS in local time
    const d = new Date("2026-04-04T10:30:00Z");
    const expected = `${String(d.getHours()).padStart(2, "0")}:${String(d.getMinutes()).padStart(2, "0")}:${String(d.getSeconds()).padStart(2, "0")}`;
    expect(screen.getByText(expected)).toBeDefined();
    // Action label in Japanese
    expect(screen.getByText("承認")).toBeDefined();
    // TaskId (first 8 chars)
    expect(screen.getByText("task-abc")).toBeDefined();
    // Boundary uses BoundaryBadge with showJapanese
    expect(screen.getByText("仕事")).toBeDefined();
  });

  it("shows Japanese action labels", () => {
    const actions: Array<{ action: string; label: string }> = [
      { action: "approve", label: "承認" },
      { action: "reject", label: "却下" },
      { action: "hold", label: "保留" },
      { action: "dispatch", label: "実行" },
      { action: "complete", label: "完了" },
      { action: "cancel", label: "キャンセル" },
      { action: "reassign", label: "再割当" },
      { action: "escalate", label: "エスカレーション" },
    ];

    const entries = actions.map((a, i) =>
      createEntry({
        id: `log-${i}`,
        action: a.action,
      }),
    );

    render(<AuditLogPanel entries={entries} />);

    for (const a of actions) {
      expect(screen.getByText(a.label)).toBeDefined();
    }
  });

  it("shows packet ID when present", () => {
    const entries = [
      createEntry({
        packetId: "pkt-12345678-abcd",
      }),
    ];

    render(<AuditLogPanel entries={entries} />);

    // packetId first 8 chars
    expect(screen.getByText("pkt-1234")).toBeDefined();
  });

  it("shows '-' for packet ID when not present", () => {
    const entries = [
      createEntry({ packetId: undefined }),
    ];

    render(<AuditLogPanel entries={entries} />);

    // The packet ID column shows "-" and the boundary column may also show "-"
    // We check that the table renders without error
    const cells = screen.getAllByText("-");
    expect(cells.length).toBeGreaterThanOrEqual(1);
  });

  it("shows '-' for boundary when not present", () => {
    const entries = [
      createEntry({ boundary: undefined }),
    ];

    render(<AuditLogPanel entries={entries} />);

    const dashes = screen.getAllByText("-");
    expect(dashes.length).toBeGreaterThanOrEqual(1);
  });

  it("renders entry count badge", () => {
    const entries = [
      createEntry({ id: "log-1" }),
      createEntry({ id: "log-2" }),
      createEntry({ id: "log-3" }),
    ];

    render(<AuditLogPanel entries={entries} />);

    expect(screen.getByText("3件")).toBeDefined();
  });

  it("uses raw action string when no Japanese label exists", () => {
    const entries = [
      createEntry({ action: "custom_action" }),
    ];

    render(<AuditLogPanel entries={entries} />);

    expect(screen.getByText("custom_action")).toBeDefined();
  });

  it("renders table headers", () => {
    const entries = [createEntry()];

    render(<AuditLogPanel entries={entries} />);

    expect(screen.getByText("時刻")).toBeDefined();
    expect(screen.getByText("アクション")).toBeDefined();
    expect(screen.getByText("タスクID")).toBeDefined();
    expect(screen.getByText("境界")).toBeDefined();
    expect(screen.getByText("パケットID")).toBeDefined();
  });
});
