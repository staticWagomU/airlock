import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { tmpdir } from "node:os";
import { afterEach, describe, expect, it } from "vitest";
import { FileReadOnlyConnectorSource } from "../connectors/file-read-only-source.js";

const tempDirs: string[] = [];

function createDir() {
  const dir = mkdtempSync(join(tmpdir(), "symphony-read-only-source-"));
  tempDirs.push(dir);
  return dir;
}

afterEach(() => {
  for (const dir of tempDirs.splice(0, tempDirs.length)) {
    rmSync(dir, { recursive: true, force: true });
  }
});

describe("FileReadOnlyConnectorSource", () => {
  it("loads records from <connector>.json and filters by accountId", async () => {
    const dir = createDir();
    writeFileSync(
      join(dir, "email.json"),
      JSON.stringify([
        {
          id: "email-1",
          kind: "email",
          accountId: "work-email-primary",
          capturedAt: "2026-04-03T00:00:00Z",
          text: "Review release note",
        },
        {
          id: "email-2",
          kind: "email",
          accountId: "private-email-primary",
          capturedAt: "2026-04-03T00:00:00Z",
          text: "Personal mail",
        },
      ]),
    );

    const source = new FileReadOnlyConnectorSource(dir);
    const records = await source.list("email", {
      accountId: "work-email-primary",
    });

    expect(records).toHaveLength(1);
    expect(records[0]?.id).toBe("email-1");
  });
});
