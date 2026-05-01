import {
  markObsidianInboxNoteProcessed,
  type ObsidianInboxNote,
  readObsidianInboxNotes,
} from "./inbox-parser.js";

type ObsidianInboxCallback = (
  notes: ObsidianInboxNote[],
) => void | Promise<void>;

export type ObsidianInboxMonitorOptions = {
  inboxDir: string;
  pollIntervalMs?: number;
  stableReadMs?: number;
  markProcessed?: boolean;
  now?: () => string;
};

export class ObsidianInboxMonitor {
  private readonly inboxDir: string;
  private readonly pollIntervalMs: number;
  private readonly stableReadMs: number;
  private readonly markProcessed: boolean;
  private readonly now: () => string;
  private readonly callbacks: ObsidianInboxCallback[] = [];
  private seenSourcePaths = new Set<string>();
  private interval: ReturnType<typeof setInterval> | null = null;
  private running = false;

  constructor(options: ObsidianInboxMonitorOptions) {
    this.inboxDir = options.inboxDir;
    this.pollIntervalMs = options.pollIntervalMs ?? 5_000;
    this.stableReadMs = options.stableReadMs ?? 500;
    this.markProcessed = options.markProcessed ?? true;
    this.now = options.now ?? (() => new Date().toISOString());
  }

  onNotes(callback: ObsidianInboxCallback): void {
    this.callbacks.push(callback);
  }

  start(): void {
    if (this.interval) return;
    this.poll().catch(() => {});
    this.interval = setInterval(() => {
      this.poll().catch(() => {});
    }, this.pollIntervalMs);
  }

  stop(): void {
    if (!this.interval) return;
    clearInterval(this.interval);
    this.interval = null;
  }

  async poll(): Promise<void> {
    if (this.running) return;
    this.running = true;
    try {
      const results = await readObsidianInboxNotes(this.inboxDir, {
        stableReadMs: this.stableReadMs,
      });
      const notes = results
        .map((result) => result.note)
        .filter((note) => !this.hasSeen(note));
      if (notes.length === 0) return;

      for (const note of notes) {
        if (note.sourcePath) {
          this.seenSourcePaths.add(note.sourcePath);
        }
      }

      for (const callback of this.callbacks) {
        await callback(notes);
      }

      if (this.markProcessed) {
        for (const note of notes) {
          if (note.sourcePath) {
            await markObsidianInboxNoteProcessed(note.sourcePath, this.now());
          }
        }
      }
    } finally {
      this.running = false;
    }
  }

  private hasSeen(note: ObsidianInboxNote): boolean {
    return note.sourcePath ? this.seenSourcePaths.has(note.sourcePath) : false;
  }
}
