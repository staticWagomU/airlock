import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import { EvidenceList, type EvidenceListProps } from "../EvidenceList.js";

afterEach(cleanup);

type EvidenceItem = EvidenceListProps["evidence"][number];

function createEvidence(overrides: Partial<EvidenceItem> = {}): EvidenceItem {
  return {
    sourceKind: "email",
    sourceRef: "msg:12345",
    excerpt: "会議は来週月曜に変更になりました",
    rationale: "日程変更に関する根拠",
    ...overrides,
  };
}

describe("EvidenceList", () => {
  it("renders 'エビデンスなし' when evidence array is empty", () => {
    render(<EvidenceList evidence={[]} />);
    expect(screen.getByText("エビデンスなし")).toBeDefined();
  });

  it.each([
    ["email", "Email"],
    ["slack", "Slack"],
    ["calendar", "Calendar"],
    ["line_works", "LINE WORKS"],
    ["todo_text", "Todo"],
    ["manual", "手動"],
    ["system", "System"],
  ] as const)(
    "renders correct badge text for sourceKind '%s' -> '%s'",
    (kind, expectedLabel) => {
      render(
        <EvidenceList evidence={[createEvidence({ sourceKind: kind })]} />,
      );
      expect(screen.getByText(expectedLabel)).toBeDefined();
    },
  );

  it("renders excerpt in blockquote style", () => {
    render(<EvidenceList evidence={[createEvidence()]} />);
    const excerpt = screen.getByText("会議は来週月曜に変更になりました");
    expect(excerpt).toBeDefined();
    // Excerpt is inside a border-left container
    const container = excerpt.closest("div.border-l-2");
    expect(container).not.toBeNull();
  });

  it("renders rationale in italic", () => {
    render(<EvidenceList evidence={[createEvidence()]} />);
    const rationale = screen.getByText("日程変更に関する根拠");
    expect(rationale).toBeDefined();
    expect(rationale.classList.contains("italic")).toBe(true);
  });

  it("renders source reference", () => {
    render(<EvidenceList evidence={[createEvidence()]} />);
    expect(screen.getByText("msg:12345")).toBeDefined();
  });

  it("renders multiple evidence items", () => {
    render(
      <EvidenceList
        evidence={[
          createEvidence({
            sourceKind: "email",
            excerpt: "最初のエビデンス",
          }),
          createEvidence({
            sourceKind: "slack",
            excerpt: "二番目のエビデンス",
          }),
          createEvidence({
            sourceKind: "calendar",
            excerpt: "三番目のエビデンス",
          }),
        ]}
      />,
    );
    expect(screen.getByText("Email")).toBeDefined();
    expect(screen.getByText("Slack")).toBeDefined();
    expect(screen.getByText("Calendar")).toBeDefined();
    expect(screen.getByText("最初のエビデンス")).toBeDefined();
    expect(screen.getByText("二番目のエビデンス")).toBeDefined();
    expect(screen.getByText("三番目のエビデンス")).toBeDefined();
    // Evidence count label
    expect(screen.getByText("3件")).toBeDefined();
  });
});
