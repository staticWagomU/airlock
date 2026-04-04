import { cleanup, render, screen } from "@testing-library/react";
import type { ProviderUsageSnapshot, UsageSummary } from "@symphony/shared";
import { afterEach, describe, expect, it } from "vitest";
import { UsageSummaryPanel } from "../UsageSummaryPanel.js";

afterEach(cleanup);

function createUsageSummary(
  overrides: Partial<UsageSummary> = {},
): UsageSummary {
  return {
    updatedAt: new Date("2026-04-04T10:00:00Z").getTime(),
    providers: [
      {
        provider: "anthropic",
        displayName: "Anthropic",
        windows: [
          { label: "Daily", usedPercent: 42 },
        ],
        plan: "Pro",
      },
    ],
    ...overrides,
  };
}

function createProvider(
  overrides: Partial<ProviderUsageSnapshot> = {},
): ProviderUsageSnapshot {
  return {
    provider: "anthropic",
    displayName: "Anthropic",
    windows: [{ label: "Daily", usedPercent: 42 }],
    ...overrides,
  };
}

describe("UsageSummaryPanel", () => {
  it("renders 'LLM 使用量' header", () => {
    render(<UsageSummaryPanel usage={null} />);
    expect(screen.getByText("LLM 使用量")).toBeDefined();
  });

  it("renders '使用量データなし' when usage is null", () => {
    render(<UsageSummaryPanel usage={null} />);
    expect(screen.getByText("使用量データなし")).toBeDefined();
  });

  it("renders provider display name", () => {
    render(<UsageSummaryPanel usage={createUsageSummary()} />);
    expect(screen.getByText("Anthropic")).toBeDefined();
  });

  it("renders plan info badge when available", () => {
    render(<UsageSummaryPanel usage={createUsageSummary()} />);
    const badge = screen.getByText("Pro");
    expect(badge).toBeDefined();
    expect(badge.className).toContain("rounded-full");
    expect(badge.className).toContain("bg-[#F0F6FF]");
  });

  it("renders error state in coral color when provider has error", () => {
    const usage = createUsageSummary({
      providers: [
        createProvider({ error: "API key expired" }),
      ],
    });
    render(<UsageSummaryPanel usage={usage} />);
    const errorEl = screen.getByText("API key expired");
    expect(errorEl).toBeDefined();
    expect(errorEl.className).toContain("text-[#F2918C]");
  });

  it("renders progress bars with correct width percentage", () => {
    render(<UsageSummaryPanel usage={createUsageSummary()} />);
    // 42% usage renders as "42%"
    expect(screen.getByText("42%")).toBeDefined();
  });

  it("shows warning color (#F2918C) when usedPercent > 80", () => {
    const usage = createUsageSummary({
      providers: [
        createProvider({
          windows: [{ label: "Daily", usedPercent: 85 }],
        }),
      ],
    });
    const { container } = render(<UsageSummaryPanel usage={usage} />);
    // The progress bar div should have the coral warning class
    const progressBar = container.querySelector(".bg-\\[\\#F2918C\\]");
    expect(progressBar).not.toBeNull();
    // The bar width should be 85%
    expect((progressBar as HTMLElement).style.width).toBe("85%");
  });

  it("uses primary color (#93B5E1) when usedPercent <= 80", () => {
    const { container } = render(
      <UsageSummaryPanel usage={createUsageSummary()} />,
    );
    const progressBar = container.querySelector(".bg-\\[\\#93B5E1\\]");
    expect(progressBar).not.toBeNull();
    expect((progressBar as HTMLElement).style.width).toBe("42%");
  });

  it("renders updatedAt timestamp", () => {
    render(<UsageSummaryPanel usage={createUsageSummary()} />);
    // The component formats with ja-JP locale (short month, day, HH:MM)
    // We can't predict the exact locale output, so just verify something renders
    // besides the header and provider name
    const usage = createUsageSummary();
    const formatted = new Date(usage.updatedAt).toLocaleString("ja-JP", {
      month: "short",
      day: "numeric",
      hour: "2-digit",
      minute: "2-digit",
    });
    expect(screen.getByText(formatted)).toBeDefined();
  });

  it("renders 'プロバイダデータなし' when providers array is empty", () => {
    const usage = createUsageSummary({ providers: [] });
    render(<UsageSummaryPanel usage={usage} />);
    expect(screen.getByText("プロバイダデータなし")).toBeDefined();
  });

  it("renders window label", () => {
    render(<UsageSummaryPanel usage={createUsageSummary()} />);
    expect(screen.getByText("Daily")).toBeDefined();
  });

  it("renders reset time when provided", () => {
    const resetAt = new Date("2026-04-04T18:00:00Z").getTime();
    const usage = createUsageSummary({
      providers: [
        createProvider({
          windows: [{ label: "Daily", usedPercent: 50, resetAt }],
        }),
      ],
    });
    render(<UsageSummaryPanel usage={usage} />);
    const formatted = new Date(resetAt).toLocaleTimeString("ja-JP", {
      hour: "2-digit",
      minute: "2-digit",
    });
    expect(screen.getByText(`リセット ${formatted}`)).toBeDefined();
  });

  it("does not render plan badge when plan is not provided", () => {
    const usage = createUsageSummary({
      providers: [createProvider({ plan: undefined })],
    });
    render(<UsageSummaryPanel usage={usage} />);
    expect(screen.queryByText("Pro")).toBeNull();
  });
});
