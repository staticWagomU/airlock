import { readFile } from "node:fs/promises";
import type { InboxEntry } from "@symphony/shared";
import { watch } from "chokidar";
import { parseInbox } from "./inbox-parser.js";

type NewEntriesCallback = (entries: InboxEntry[]) => void;

/**
 * Monitors an inbox.txt file for changes and emits new entries.
 */
export class AmbientMonitor {
  private readonly inboxPath: string;
  private watcher: ReturnType<typeof watch> | null = null;
  private previousContent = "";
  private callbacks: NewEntriesCallback[] = [];
  private debounceTimer: ReturnType<typeof setTimeout> | null = null;
  private readonly debounceMs: number;

  constructor(inboxPath: string, debounceMs = 300) {
    this.inboxPath = inboxPath;
    this.debounceMs = debounceMs;
  }

  /**
   * Start watching the inbox file for changes.
   */
  start(): void {
    this.watcher = watch(this.inboxPath, {
      persistent: true,
      ignoreInitial: false,
    });

    this.watcher.on("add", () => this.scheduleCheck());
    this.watcher.on("change", () => this.scheduleCheck());
  }

  /**
   * Stop watching the inbox file.
   */
  async stop(): Promise<void> {
    if (this.debounceTimer) {
      clearTimeout(this.debounceTimer);
      this.debounceTimer = null;
    }
    if (this.watcher) {
      await this.watcher.close();
      this.watcher = null;
    }
  }

  /**
   * Register a callback for new inbox entries.
   */
  onNewEntries(callback: NewEntriesCallback): void {
    this.callbacks.push(callback);
  }

  /**
   * Schedule a debounced check for new entries.
   */
  private scheduleCheck(): void {
    if (this.debounceTimer) {
      clearTimeout(this.debounceTimer);
    }
    this.debounceTimer = setTimeout(() => {
      this.checkForNewEntries().catch(() => {
        // Silently ignore read errors (file may be mid-write)
      });
    }, this.debounceMs);
  }

  /**
   * Read the file and detect new entries since last check.
   */
  private async checkForNewEntries(): Promise<void> {
    let content: string;
    try {
      content = await readFile(this.inboxPath, "utf-8");
    } catch {
      return;
    }

    const previousEntries = parseInbox(this.previousContent);
    const currentEntries = parseInbox(content);
    this.previousContent = content;

    // Find entries in current that were not in previous (by raw line)
    const previousRawSet = new Set(previousEntries.map((e) => e.raw));
    const newEntries = currentEntries.filter((e) => !previousRawSet.has(e.raw));

    if (newEntries.length > 0) {
      for (const callback of this.callbacks) {
        callback(newEntries);
      }
    }
  }
}
