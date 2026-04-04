import type { PromotionCandidate } from "@symphony/shared";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { MemoryPromotionPanel } from "../MemoryPromotionPanel.js";

afterEach(cleanup);

function createCandidate(
  overrides: Partial<PromotionCandidate> = {},
): PromotionCandidate {
  return {
    id: "promo-1",
    boundary: "work",
    entries: ["stm-1"],
    suggestedFact: "repo uses pnpm monorepo",
    suggestedKind: "project_fact",
    confidence: 0.85,
    status: "pending",
    createdAt: "2026-01-01T00:00:00Z",
    ...overrides,
  };
}

describe("MemoryPromotionPanel", () => {
  it("renders empty message when no pending candidates", () => {
    render(
      <MemoryPromotionPanel
        candidates={[]}
        onApprove={() => {}}
        onReject={() => {}}
      />,
    );

    expect(screen.getByText("昇格候補はありません")).toBeDefined();
  });

  it("renders candidate count badge with correct number", () => {
    const candidates = [
      createCandidate({ id: "promo-1" }),
      createCandidate({ id: "promo-2" }),
      createCandidate({ id: "promo-3" }),
    ];

    render(
      <MemoryPromotionPanel
        candidates={candidates}
        onApprove={() => {}}
        onReject={() => {}}
      />,
    );

    expect(screen.getByText("3")).toBeDefined();
  });

  it("renders candidate's suggestedFact text", () => {
    render(
      <MemoryPromotionPanel
        candidates={[
          createCandidate({ suggestedFact: "TypeScript strict mode is enforced" }),
        ]}
        onApprove={() => {}}
        onReject={() => {}}
      />,
    );

    expect(
      screen.getByText("TypeScript strict mode is enforced"),
    ).toBeDefined();
  });

  it("renders boundary label '仕事' for work candidate", () => {
    render(
      <MemoryPromotionPanel
        candidates={[createCandidate({ boundary: "work" })]}
        onApprove={() => {}}
        onReject={() => {}}
      />,
    );

    expect(screen.getByText("仕事")).toBeDefined();
  });

  it("renders boundary label '私用' for private candidate", () => {
    render(
      <MemoryPromotionPanel
        candidates={[createCandidate({ boundary: "private" })]}
        onApprove={() => {}}
        onReject={() => {}}
      />,
    );

    expect(screen.getByText("私用")).toBeDefined();
  });

  it("renders confidence percentage", () => {
    render(
      <MemoryPromotionPanel
        candidates={[createCandidate({ confidence: 0.85 })]}
        onApprove={() => {}}
        onReject={() => {}}
      />,
    );

    expect(screen.getByText("85%")).toBeDefined();
  });

  it("renders kind label for candidate", () => {
    render(
      <MemoryPromotionPanel
        candidates={[createCandidate({ suggestedKind: "meeting_fact" })]}
        onApprove={() => {}}
        onReject={() => {}}
      />,
    );

    expect(screen.getByText("会議")).toBeDefined();
  });

  it("calls onApprove with correct candidateId when approve button clicked", () => {
    const onApprove = vi.fn();

    render(
      <MemoryPromotionPanel
        candidates={[createCandidate({ id: "promo-42" })]}
        onApprove={onApprove}
        onReject={() => {}}
      />,
    );

    fireEvent.click(screen.getByText("承認"));
    expect(onApprove).toHaveBeenCalledWith("promo-42");
  });

  it("calls onReject with correct candidateId when reject button clicked", () => {
    const onReject = vi.fn();

    render(
      <MemoryPromotionPanel
        candidates={[createCandidate({ id: "promo-99" })]}
        onApprove={() => {}}
        onReject={onReject}
      />,
    );

    fireEvent.click(screen.getByText("却下"));
    expect(onReject).toHaveBeenCalledWith("promo-99");
  });

  it("only shows candidates with status 'pending'", () => {
    const candidates = [
      createCandidate({
        id: "pending-1",
        suggestedFact: "Pending fact",
        status: "pending",
      }),
      createCandidate({
        id: "approved-1",
        suggestedFact: "Approved fact",
        status: "approved",
      }),
      createCandidate({
        id: "rejected-1",
        suggestedFact: "Rejected fact",
        status: "rejected",
      }),
    ];

    render(
      <MemoryPromotionPanel
        candidates={candidates}
        onApprove={() => {}}
        onReject={() => {}}
      />,
    );

    expect(screen.getByText("Pending fact")).toBeDefined();
    expect(screen.queryByText("Approved fact")).toBeNull();
    expect(screen.queryByText("Rejected fact")).toBeNull();
    // Badge should show 1 (only the pending candidate)
    expect(screen.getByText("1")).toBeDefined();
  });

  it("renders multiple pending candidates in list", () => {
    const candidates = [
      createCandidate({
        id: "promo-a",
        suggestedFact: "Fact alpha",
        boundary: "work",
      }),
      createCandidate({
        id: "promo-b",
        suggestedFact: "Fact beta",
        boundary: "private",
      }),
      createCandidate({
        id: "promo-c",
        suggestedFact: "Fact gamma",
        suggestedKind: "preference_fact",
      }),
    ];

    render(
      <MemoryPromotionPanel
        candidates={candidates}
        onApprove={() => {}}
        onReject={() => {}}
      />,
    );

    expect(screen.getByText("Fact alpha")).toBeDefined();
    expect(screen.getByText("Fact beta")).toBeDefined();
    expect(screen.getByText("Fact gamma")).toBeDefined();
    // promo-a and promo-c are work, promo-b is private
    expect(screen.getAllByText("仕事")).toHaveLength(2);
    expect(screen.getAllByText("私用")).toHaveLength(1);
    expect(screen.getByText("好み")).toBeDefined();
    // 3 approve + 3 reject buttons
    expect(screen.getAllByText("承認")).toHaveLength(3);
    expect(screen.getAllByText("却下")).toHaveLength(3);
  });
});
