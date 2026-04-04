import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import {
  EscalationBanner,
  type EscalationBannerProps,
} from "../EscalationBanner.js";

afterEach(cleanup);

function createEscalation(
  overrides: Partial<EscalationBannerProps["escalations"][number]> = {},
): EscalationBannerProps["escalations"][number] {
  return {
    taskId: "task-abcd1234-5678",
    reason: "タイムアウトしました",
    severity: "info",
    timestamp: "2026-04-04T10:00:00Z",
    ...overrides,
  };
}

describe("EscalationBanner", () => {
  it("renders nothing when escalations array is empty", () => {
    const { container } = render(<EscalationBanner escalations={[]} />);
    expect(container.innerHTML).toBe("");
  });

  it("renders 'エスカレーション' header with count", () => {
    const escalations = [
      createEscalation({ taskId: "task-001" }),
      createEscalation({ taskId: "task-002" }),
    ];

    render(<EscalationBanner escalations={escalations} />);

    expect(screen.getByText("エスカレーション")).toBeDefined();
    expect(screen.getByText("2件")).toBeDefined();
  });

  it("shows info severity with blue style", () => {
    const { container } = render(
      <EscalationBanner
        escalations={[createEscalation({ severity: "info" })]}
      />,
    );

    const banner = container.firstChild as HTMLElement;
    expect(banner.className).toContain("bg-[#EBF2FA]");
    expect(banner.className).toContain("border-[#93B5E1]");
  });

  it("shows warning severity with amber style", () => {
    const { container } = render(
      <EscalationBanner
        escalations={[createEscalation({ severity: "warning" })]}
      />,
    );

    const banner = container.firstChild as HTMLElement;
    expect(banner.className).toContain("bg-[#FFF8EF]");
    expect(banner.className).toContain("border-[#FFD6A5]");
  });

  it("shows critical severity with coral style", () => {
    const { container } = render(
      <EscalationBanner
        escalations={[createEscalation({ severity: "critical" })]}
      />,
    );

    const banner = container.firstChild as HTMLElement;
    expect(banner.className).toContain("bg-[#FFF0EF]");
    expect(banner.className).toContain("border-[#F2918C]");
  });

  it("shows most recent escalation reason", () => {
    const escalations = [
      createEscalation({ reason: "最初の理由" }),
      createEscalation({ reason: "最新の理由" }),
    ];

    render(<EscalationBanner escalations={escalations} />);

    expect(screen.getByText("最新の理由")).toBeDefined();
  });

  it("shows task ID (first 8 chars)", () => {
    render(
      <EscalationBanner
        escalations={[createEscalation({ taskId: "task-abcd1234-5678" })]}
      />,
    );

    expect(screen.getByText("task-abc")).toBeDefined();
  });

  it("dismiss button calls onDismiss", () => {
    const onDismiss = vi.fn();

    render(
      <EscalationBanner
        escalations={[createEscalation()]}
        onDismiss={onDismiss}
      />,
    );

    fireEvent.click(screen.getByText("クリア"));
    expect(onDismiss).toHaveBeenCalledTimes(1);
  });

  it("does not render dismiss button when onDismiss is not provided", () => {
    render(
      <EscalationBanner escalations={[createEscalation()]} />,
    );

    expect(screen.queryByText("クリア")).toBeNull();
  });

  it("uses highest severity style when mixed severities", () => {
    const escalations = [
      createEscalation({ severity: "info" }),
      createEscalation({ severity: "critical" }),
      createEscalation({ severity: "warning" }),
    ];

    const { container } = render(
      <EscalationBanner escalations={escalations} />,
    );

    const banner = container.firstChild as HTMLElement;
    // critical is highest
    expect(banner.className).toContain("bg-[#FFF0EF]");
    expect(banner.className).toContain("border-[#F2918C]");
  });
});
