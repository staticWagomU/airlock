import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import {
  EnrichmentPanel,
  type EnrichmentPanelProps,
} from "../EnrichmentPanel.js";

afterEach(cleanup);

function createEnrichment(
  overrides: Partial<NonNullable<EnrichmentPanelProps["enrichment"]>> = {},
): NonNullable<EnrichmentPanelProps["enrichment"]> {
  return {
    summary: "タスクの概要です",
    goal: "月末までにレポートを完成させる",
    dueDateCandidate: "2026-04-10",
    nextActions: ["資料を集める", "下書きを書く", "レビューを依頼する"],
    relatedLinks: [
      "https://example.com/doc1",
      "https://example.com/doc2",
    ],
    replyDraft: "お疲れ様です。確認しました。",
    researchMemo: "調査の詳細メモ内容",
    confidence: 0.85,
    generatedAt: "2026-04-04T10:00:00Z",
    ...overrides,
  };
}

describe("EnrichmentPanel", () => {
  it("renders 'Enrichment なし' when enrichment is undefined", () => {
    render(<EnrichmentPanel enrichment={undefined} />);
    expect(screen.getByText("Enrichment なし")).toBeDefined();
  });

  it("renders summary text when provided", () => {
    render(<EnrichmentPanel enrichment={createEnrichment()} />);
    expect(screen.getByText("タスクの概要です")).toBeDefined();
    expect(screen.getByText("要約")).toBeDefined();
  });

  it("renders goal in highlighted section", () => {
    render(<EnrichmentPanel enrichment={createEnrichment()} />);
    const goalText = screen.getByText("月末までにレポートを完成させる");
    expect(goalText).toBeDefined();
    expect(screen.getByText("ゴール")).toBeDefined();
    // Goal container has the highlighted bg
    const goalContainer = goalText.closest("div.rounded-xl");
    expect(goalContainer).not.toBeNull();
  });

  it("renders due date candidate", () => {
    render(<EnrichmentPanel enrichment={createEnrichment()} />);
    expect(screen.getByText("期日候補")).toBeDefined();
    expect(screen.getByText("2026-04-10")).toBeDefined();
  });

  it("renders next actions as numbered list", () => {
    render(<EnrichmentPanel enrichment={createEnrichment()} />);
    expect(screen.getByText("次のアクション")).toBeDefined();
    expect(screen.getByText("資料を集める")).toBeDefined();
    expect(screen.getByText("下書きを書く")).toBeDefined();
    expect(screen.getByText("レビューを依頼する")).toBeDefined();
    // Verify it's an ordered list
    const list = screen.getByText("資料を集める").closest("ol");
    expect(list).not.toBeNull();
  });

  it("renders related links", () => {
    render(<EnrichmentPanel enrichment={createEnrichment()} />);
    expect(screen.getByText("関連リンク")).toBeDefined();
    const link1 = screen.getByText("https://example.com/doc1");
    expect(link1.tagName).toBe("A");
    expect(link1.getAttribute("href")).toBe("https://example.com/doc1");
    expect(link1.getAttribute("target")).toBe("_blank");
    const link2 = screen.getByText("https://example.com/doc2");
    expect(link2.tagName).toBe("A");
  });

  it("renders reply draft in quoted style", () => {
    render(<EnrichmentPanel enrichment={createEnrichment()} />);
    expect(screen.getByText("返信ドラフト")).toBeDefined();
    const draftText = screen.getByText("お疲れ様です。確認しました。");
    expect(draftText).toBeDefined();
    // Reply draft is wrapped in a border-left container
    const container = draftText.closest("div.border-l-2");
    expect(container).not.toBeNull();
  });

  it("research memo is collapsed by default", () => {
    render(<EnrichmentPanel enrichment={createEnrichment()} />);
    expect(screen.getByText("調査メモ")).toBeDefined();
    expect(screen.getByText("詳細を表示")).toBeDefined();
    // Memo content should NOT be visible
    expect(screen.queryByText("調査の詳細メモ内容")).toBeNull();
  });

  it("clicking toggle expands research memo", () => {
    render(<EnrichmentPanel enrichment={createEnrichment()} />);
    // Initially collapsed
    expect(screen.queryByText("調査の詳細メモ内容")).toBeNull();

    fireEvent.click(screen.getByText("詳細を表示"));

    // Now expanded
    expect(screen.getByText("調査の詳細メモ内容")).toBeDefined();
    expect(screen.getByText("閉じる")).toBeDefined();
  });

  it("renders confidence percentage", () => {
    render(<EnrichmentPanel enrichment={createEnrichment()} />);
    expect(screen.getByText("信頼度")).toBeDefined();
    expect(screen.getByText("85%")).toBeDefined();
  });

  it("renders 'AI が生成' label with timestamp", () => {
    render(<EnrichmentPanel enrichment={createEnrichment()} />);
    // The text uses &middot; which renders as "AI が生成 · 2026-04-04T10:00:00Z"
    const genLabel = screen.getByText(/AI が生成/);
    expect(genLabel).toBeDefined();
    expect(genLabel.textContent).toContain("2026-04-04T10:00:00Z");
  });
});
