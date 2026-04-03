import type { ConnectorConfiguration } from "@symphony/shared";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { SqliteConnectorConfigStore } from "../sqlite-connector-config-store.js";

describe("SqliteConnectorConfigStore", () => {
  let store: SqliteConnectorConfigStore;

  beforeEach(() => {
    store = new SqliteConnectorConfigStore(":memory:");
  });

  afterEach(() => {
    store?.close();
  });

  it("seeds default connector configurations", () => {
    expect(store.list().length).toBeGreaterThan(0);
    expect(store.list("work").some((entry) => entry.id === "work-email-default")).toBe(
      true,
    );
  });

  it("upserts sanitized connector configuration", () => {
    const configuration: ConnectorConfiguration = {
      id: "work-slack-default",
      connector: "slack",
      boundary: "work",
      accountId: "work-slack-primary",
      label: "Work Slack",
      enabled: true,
      modes: ["read", "draft", "send"],
      source: "user",
    };

    const updated = store.upsert(configuration);
    expect(updated.modes).toEqual(["read", "draft"]);
  });
});
