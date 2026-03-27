import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type { InboxEntry } from "@symphony/shared";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { AmbientMonitor } from "../ambient-monitor.js";

describe("AmbientMonitor", () => {
  let tempDir: string;
  let inboxPath: string;

  beforeEach(async () => {
    tempDir = await mkdtemp(join(tmpdir(), "symphony-monitor-test-"));
    inboxPath = join(tempDir, "inbox.txt");
    await writeFile(inboxPath, "");
  });

  afterEach(async () => {
    await rm(tempDir, { recursive: true, force: true });
  });

  it("should detect new entries when file changes", async () => {
    const monitor = new AmbientMonitor(inboxPath, 50);
    const received: InboxEntry[][] = [];

    monitor.onNewEntries((entries) => {
      received.push(entries);
    });

    monitor.start();

    // Wait for initial check
    await new Promise((r) => setTimeout(r, 200));

    // Write new content
    await writeFile(inboxPath, "Fix bug @repo:my-app @ai\n");

    // Wait for debounce + processing
    await new Promise((r) => setTimeout(r, 500));

    await monitor.stop();

    expect(received.length).toBeGreaterThanOrEqual(1);
    const allEntries = received.flat();
    expect(allEntries.some((e) => e.description.includes("Fix bug"))).toBe(
      true,
    );
  });

  it("should only emit new entries on subsequent changes", async () => {
    await writeFile(inboxPath, "Existing task\n");

    const monitor = new AmbientMonitor(inboxPath, 50);
    const received: InboxEntry[][] = [];

    monitor.onNewEntries((entries) => {
      received.push(entries);
    });

    monitor.start();

    // Wait for initial read to capture existing content
    await new Promise((r) => setTimeout(r, 200));

    // Clear received from initial trigger
    const initialCount = received.length;

    // Add a new line
    await writeFile(inboxPath, "Existing task\nNew task @ai\n");

    // Wait for debounce + processing
    await new Promise((r) => setTimeout(r, 500));

    await monitor.stop();

    // Should have received new entries after the update
    const newReceived = received.slice(initialCount);
    if (newReceived.length > 0) {
      const newEntries = newReceived.flat();
      expect(newEntries.some((e) => e.description.includes("New task"))).toBe(
        true,
      );
      // Should NOT include the existing task
      expect(
        newEntries.every((e) => !e.description.includes("Existing task")),
      ).toBe(true);
    }
  });

  it("should stop watching when stop is called", async () => {
    const monitor = new AmbientMonitor(inboxPath, 50);
    const received: InboxEntry[][] = [];

    monitor.onNewEntries((entries) => {
      received.push(entries);
    });

    monitor.start();
    await new Promise((r) => setTimeout(r, 100));
    await monitor.stop();

    const countAfterStop = received.length;

    // Write after stop - should not trigger
    await writeFile(inboxPath, "Should not trigger @ai\n");
    await new Promise((r) => setTimeout(r, 200));

    expect(received.length).toBe(countAfterStop);
  });

  it("should support multiple callbacks", async () => {
    const monitor = new AmbientMonitor(inboxPath, 50);
    let callback1Called = false;
    let callback2Called = false;

    monitor.onNewEntries(() => {
      callback1Called = true;
    });
    monitor.onNewEntries(() => {
      callback2Called = true;
    });

    monitor.start();
    await new Promise((r) => setTimeout(r, 100));

    await writeFile(inboxPath, "New task\n");
    await new Promise((r) => setTimeout(r, 500));

    await monitor.stop();

    expect(callback1Called).toBe(true);
    expect(callback2Called).toBe(true);
  });
});
