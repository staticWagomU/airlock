import type { ConnectorConfiguration } from "@symphony/shared";
import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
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
});
