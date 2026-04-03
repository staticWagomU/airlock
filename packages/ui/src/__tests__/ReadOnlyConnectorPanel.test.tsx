import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { ReadOnlyConnectorPanel } from "../ReadOnlyConnectorPanel.js";

afterEach(cleanup);

describe("ReadOnlyConnectorPanel", () => {
  it("renders connectors", () => {
    render(
      <ReadOnlyConnectorPanel
        connectors={[
          { kind: "email", accessProfile: "read-only" },
          { kind: "slack", accessProfile: "draft-only" },
        ]}
        selectedBoundary="work"
      />,
    );

    expect(screen.getByText("email")).toBeDefined();
    expect(screen.getByText("slack")).toBeDefined();
  });

  it("calls onIngest for a connector", () => {
    const onIngest = vi.fn();
    render(
      <ReadOnlyConnectorPanel
        connectors={[{ kind: "email", accessProfile: "read-only" }]}
        selectedBoundary="work"
        onIngest={onIngest}
      />,
    );

    fireEvent.click(screen.getByText("Ingest"));
    expect(onIngest).toHaveBeenCalledWith("email");
  });
});
