import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { BoundaryBadge } from "../BoundaryBadge.js";

afterEach(cleanup);

describe("BoundaryBadge", () => {
  it("renders 'Work' label for work boundary", () => {
    render(<BoundaryBadge boundary="work" />);
    expect(screen.getByText("Work")).toBeDefined();
  });

  it("renders 'Private' label for private boundary", () => {
    render(<BoundaryBadge boundary="private" />);
    expect(screen.getByText("Private")).toBeDefined();
  });

  it("renders 'Ambiguous' label for ambiguous boundary", () => {
    render(<BoundaryBadge boundary="ambiguous" />);
    expect(screen.getByText("Ambiguous")).toBeDefined();
  });

  it("shows Japanese labels when showJapanese=true", () => {
    const { rerender } = render(
      <BoundaryBadge boundary="work" showJapanese />,
    );
    expect(screen.getByText("仕事")).toBeDefined();

    rerender(<BoundaryBadge boundary="private" showJapanese />);
    expect(screen.getByText("私用")).toBeDefined();

    rerender(<BoundaryBadge boundary="ambiguous" showJapanese />);
    expect(screen.getByText("未分類")).toBeDefined();
  });

  it("shows confidence indicator when confidence is not 'high'", () => {
    const { rerender } = render(
      <BoundaryBadge boundary="work" confidence="medium" />,
    );
    expect(screen.getByText("(medium)")).toBeDefined();

    rerender(<BoundaryBadge boundary="work" confidence="low" />);
    expect(screen.getByText("(low)")).toBeDefined();
  });

  it("does NOT show confidence indicator when confidence is 'high'", () => {
    render(<BoundaryBadge boundary="work" confidence="high" />);
    expect(screen.queryByText("(high)")).toBeNull();
  });

  it("applies sm size class by default", () => {
    render(<BoundaryBadge boundary="work" />);
    const badge = screen.getByText("Work").closest("span") as HTMLSpanElement;
    expect(badge.className).toContain("text-xs");
    expect(badge.className).toContain("px-2");
  });

  it("applies md size class when size='md'", () => {
    render(<BoundaryBadge boundary="work" size="md" />);
    const badge = screen.getByText("Work").closest("span") as HTMLSpanElement;
    expect(badge.className).toContain("text-sm");
    expect(badge.className).toContain("px-3");
  });

  it("calls onClick when clicked", () => {
    const onClick = vi.fn();
    render(<BoundaryBadge boundary="work" onClick={onClick} />);
    fireEvent.click(screen.getByText("Work"));
    expect(onClick).toHaveBeenCalledTimes(1);
  });

  it("has role='button' when onClick provided", () => {
    render(<BoundaryBadge boundary="work" onClick={() => {}} />);
    expect(screen.getByRole("button")).toBeDefined();
  });

  it("does NOT have role='button' when no onClick", () => {
    render(<BoundaryBadge boundary="work" />);
    expect(screen.queryByRole("button")).toBeNull();
  });
});
