import { mkdtempSync, rmSync } from "node:fs";
import { join } from "node:path";
import { tmpdir } from "node:os";
import type { ConnectorConfiguration } from "@symphony/shared";
import { afterEach, describe, expect, it } from "vitest";
import { PartitionedConnectorConfigStore } from "../partitioned-connector-config-store.js";

const tempDirs: string[] = [];

function createDir() {
  const dir = mkdtempSync(join(tmpdir(), "symphony-connector-config-"));
  tempDirs.push(dir);
  return dir;
}

afterEach(() => {
  for (const dir of tempDirs.splice(0, tempDirs.length)) {
    rmSync(dir, { recursive: true, force: true });
  }
});

describe("PartitionedConnectorConfigStore", () => {
  it("stores configurations in boundary-specific backing stores", () => {
    const store = new PartitionedConnectorConfigStore(createDir());
    const configuration: ConnectorConfiguration = {
      id: "private-email-custom",
      connector: "email",
      boundary: "private",
      accountId: "private-email-alt",
      label: "Private Email Alt",
      enabled: true,
      modes: ["read", "draft"],
      source: "user",
    };

    store.upsert(configuration);

    expect(store.list("private").some((entry) => entry.id === configuration.id)).toBe(
      true,
    );
    expect(store.list("work").some((entry) => entry.id === configuration.id)).toBe(
      false,
    );
  });

  it("replaces configurations per boundary", () => {
    const store = new PartitionedConnectorConfigStore(createDir());
    const nextConfigs: ConnectorConfiguration[] = [
      {
        id: "work-email-only",
        connector: "email",
        boundary: "work",
        accountId: "work-email-primary",
        label: "Work Email",
        enabled: true,
        modes: ["read"],
        source: "user",
      },
    ];

    store.replace(nextConfigs);

    expect(store.list("work").map((entry) => entry.id)).toEqual(["work-email-only"]);
    expect(store.list("private")).toEqual([]);
  });
});
