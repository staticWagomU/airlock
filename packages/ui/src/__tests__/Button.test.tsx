import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { Button } from "../Button.js";

afterEach(cleanup);

describe("Button", () => {
  it("renders outline variant", () => {
    render(<Button variant="outline">Click me</Button>);
    const btn = screen.getByRole("button", { name: "Click me" });
    expect(btn).toBeDefined();
    expect(btn.className).toContain("border");
  });

  it("renders cta variant with pill shape", () => {
    render(<Button variant="cta">Save</Button>);
    const btn = screen.getByRole("button", { name: "Save" });
    expect(btn).toBeDefined();
    expect(btn.className).toContain("rounded-[20px]");
    expect(btn.className).toContain("bg-[#F2918C]");
  });

  it("renders triage variant with key hint", () => {
    render(
      <Button variant="triage" keyHint="[A]">
        AI実行
      </Button>,
    );
    const btn = screen.getByRole("button");
    expect(btn).toBeDefined();
    expect(btn.className).toContain("rounded-full");
    expect(screen.getByText("[A]")).toBeDefined();
  });

  it("calls onClick when clicked", () => {
    const onClick = vi.fn();
    render(
      <Button variant="outline" onClick={onClick}>
        Click
      </Button>,
    );
    fireEvent.click(screen.getByRole("button"));
    expect(onClick).toHaveBeenCalledTimes(1);
  });

  it("is disabled when disabled prop is true", () => {
    render(
      <Button variant="outline" disabled>
        Disabled
      </Button>,
    );
    const btn = screen.getByRole("button") as HTMLButtonElement;
    expect(btn.disabled).toBe(true);
  });
});
