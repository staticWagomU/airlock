import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { AmbientCaptureForm } from "../AmbientCaptureForm.js";

afterEach(cleanup);

describe("AmbientCaptureForm", () => {
  it("submits input with selected boundary", async () => {
    const onSubmit = vi.fn().mockResolvedValue(undefined);
    render(
      <AmbientCaptureForm
        defaultBoundary="work"
        enabled
        onSubmit={onSubmit}
      />,
    );

    fireEvent.click(screen.getByText("Private"));
    fireEvent.change(screen.getByPlaceholderText(/例:/), {
      target: { value: "Buy milk" },
    });
    fireEvent.click(screen.getByText("取り込む"));

    expect(onSubmit).toHaveBeenCalledWith("Buy milk", "private");
  });

  it("disables submit when not enabled", () => {
    render(
      <AmbientCaptureForm
        defaultBoundary="work"
        enabled={false}
        onSubmit={() => {}}
      />,
    );

    expect(screen.getByText("ブラウザ単体では取り込みは無効です")).toBeDefined();
  });
});

