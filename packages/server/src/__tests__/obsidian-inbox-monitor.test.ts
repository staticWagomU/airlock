import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it, vi } from "vitest";
import { readObsidianInboxNotes } from "../inbox-parser.js";
import { ObsidianInboxMonitor } from "../obsidian-inbox-monitor.js";

describe("ObsidianInboxMonitor", () => {
  it("polls inbox notes once and marks them processed", async () => {
    const dir = await mkdtemp(join(tmpdir(), "airlock-obsidian-monitor-"));
    try {
      const filePath = join(dir, "task.md");
      await writeFile(
        filePath,
        ["---", "boundary: work", "---", "Implement task"].join("\n"),
      );
      const monitor = new ObsidianInboxMonitor({
        inboxDir: dir,
        now: () => "2026-05-01T00:00:00.000Z",
        stableReadMs: 0,
      });
      const callback = vi.fn();
      monitor.onNotes(callback);

      await monitor.poll();
      await monitor.poll();

      expect(callback).toHaveBeenCalledTimes(1);
      expect(callback.mock.calls[0][0][0].entry.raw).toBe("Implement task");
      expect(await readObsidianInboxNotes(dir)).toHaveLength(0);
      const processed = await readObsidianInboxNotes(dir, {
        includeProcessed: true,
      });
      expect(processed[0].note.hints.processedAt).toBe(
        "2026-05-01T00:00:00.000Z",
      );
    } finally {
      await rm(dir, { recursive: true, force: true });
    }
  });

  it("does not mark processed when callback fails", async () => {
    const dir = await mkdtemp(join(tmpdir(), "airlock-obsidian-monitor-"));
    try {
      await writeFile(join(dir, "task.md"), "Implement task");
      const monitor = new ObsidianInboxMonitor({
        inboxDir: dir,
        stableReadMs: 0,
      });
      monitor.onNotes(async () => {
        throw new Error("ingest failed");
      });

      await expect(monitor.poll()).rejects.toThrow("ingest failed");

      expect(await readObsidianInboxNotes(dir)).toHaveLength(1);
    } finally {
      await rm(dir, { recursive: true, force: true });
    }
  });
});
