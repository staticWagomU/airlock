import type { ConnectorConfiguration } from "@symphony/shared";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { ConnectorConfigurationPanel } from "../ConnectorConfigurationPanel.js";

afterEach(cleanup);

function createConfiguration(
  overrides: Partial<ConnectorConfiguration> = {},
): ConnectorConfiguration {
  return {
    id: "work-email-default",
    connector: "email",
    boundary: "work",
    accountId: "work-email-primary",
    label: "Work Email",
    enabled: true,
    modes: ["read", "draft"],
    source: "default",
    ...overrides,
  };
}

describe("ConnectorConfigurationPanel", () => {
  it("renders configurations for the selected boundary", () => {
    render(
      <ConnectorConfigurationPanel
        selectedBoundary="work"
        configurations={[
          createConfiguration(),
          createConfiguration({
            id: "private-email-default",
            boundary: "private",
            label: "Private Email",
            accountId: "private-email-primary",
          }),
        ]}
      />,
    );

    expect(screen.getByText("Work Email")).toBeDefined();
    expect(screen.queryByText("Private Email")).toBeNull();
  });

  it("shows empty state", () => {
    render(
      <ConnectorConfigurationPanel
        selectedBoundary="ambiguous"
        configurations={[]}
      />,
    );

    expect(screen.getByText("設定された connector はありません")).toBeDefined();
  });

  it("calls toggle handlers", () => {
    const configuration = createConfiguration();
    const onToggleEnabled = vi.fn();
    const onToggleMode = vi.fn();

    render(
      <ConnectorConfigurationPanel
        selectedBoundary="work"
        configurations={[configuration]}
        onToggleEnabled={onToggleEnabled}
        onToggleMode={onToggleMode}
      />,
    );

    fireEvent.click(screen.getByText("Disable"));
    fireEvent.click(screen.getByText("read"));

    expect(onToggleEnabled).toHaveBeenCalledWith(configuration);
    expect(onToggleMode).toHaveBeenCalledWith(configuration, "read");
  });

  it("disables policy-forbidden modes", () => {
    const onToggleMode = vi.fn();
    render(
      <ConnectorConfigurationPanel
        selectedBoundary="work"
        configurations={[
          createConfiguration({
            connector: "slack",
            modes: ["read", "draft"],
          }),
        ]}
        onToggleMode={onToggleMode}
      />,
    );

    const sendButton = screen.getByText("send") as HTMLButtonElement;
    expect(sendButton.disabled).toBe(true);
    fireEvent.click(sendButton);
    expect(onToggleMode).not.toHaveBeenCalledWith(
      expect.anything(),
      "send",
    );
  });
});
