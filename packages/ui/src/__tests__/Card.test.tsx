import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { Card } from "../Card.js";

afterEach(cleanup);

describe("Card", () => {
  it("renders children", () => {
    render(<Card>Card content</Card>);
    expect(screen.getByText("Card content")).toBeDefined();
  });

  it("applies rounded and border styles", () => {
    const { container } = render(<Card>Content</Card>);
    const div = container.firstElementChild as HTMLElement;
    expect(div.className).toContain("rounded-2xl");
    expect(div.className).toContain("border");
  });

  it("calls onClick when clicked", () => {
    const onClick = vi.fn();
    render(<Card onClick={onClick}>Clickable</Card>);
    fireEvent.click(screen.getByText("Clickable"));
    expect(onClick).toHaveBeenCalledTimes(1);
  });

  it("has button role when clickable", () => {
    const onClick = vi.fn();
    render(<Card onClick={onClick}>Clickable</Card>);
    expect(screen.getByRole("button")).toBeDefined();
  });

  it("does not have button role when not clickable", () => {
    render(<Card>Static</Card>);
    expect(screen.queryByRole("button")).toBeNull();
  });
});
