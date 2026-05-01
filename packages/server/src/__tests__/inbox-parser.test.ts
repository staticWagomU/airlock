import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import {
  markLineAsProcessed,
  markObsidianInboxNoteProcessed,
  parseInbox,
  parseObsidianInboxNote,
  readObsidianInboxNotes,
} from "../inbox-parser.js";

describe("parseInbox", () => {
  it("should parse valid lines into InboxEntry objects", () => {
    const content = "Fix the login bug @repo:my-app @ai\nUpdate docs @human";
    const entries = parseInbox(content);

    expect(entries).toHaveLength(2);
    expect(entries[0].description).toBe("Fix the login bug");
    expect(entries[0].repo).toBe("my-app");
    expect(entries[0].mode).toBe("ai");
    expect(entries[1].mode).toBe("human");
  });

  it("should skip empty lines and comment lines", () => {
    const content = [
      "# This is a comment",
      "",
      "Real task @ai",
      "  ",
      "# Another comment",
      "Another task",
    ].join("\n");

    const entries = parseInbox(content);
    expect(entries).toHaveLength(2);
    expect(entries[0].description).toBe("Real task");
    expect(entries[1].description).toBe("Another task");
  });

  it("should skip processed lines (checkmark or x prefix)", () => {
    const content = [
      "\u2713 Already done task",
      "x Rejected task",
      "Active task @repo:foo",
    ].join("\n");

    const entries = parseInbox(content);
    expect(entries).toHaveLength(1);
    expect(entries[0].description).toBe("Active task");
    expect(entries[0].repo).toBe("foo");
  });

  it("should return empty array for empty content", () => {
    expect(parseInbox("")).toHaveLength(0);
    expect(parseInbox("  \n  \n")).toHaveLength(0);
  });

  it("should parse tags correctly from raw line", () => {
    const content = "Deploy service @repo:backend @on:prod-server @ai";
    const entries = parseInbox(content);

    expect(entries).toHaveLength(1);
    expect(entries[0].repo).toBe("backend");
    expect(entries[0].host).toBe("prod-server");
    expect(entries[0].mode).toBe("ai");
  });
});

describe("markLineAsProcessed", () => {
  it("should prefix the specified line with a checkmark", () => {
    const content = "line0\nline1\nline2";
    const result = markLineAsProcessed(content, 1);
    expect(result).toBe("line0\n\u2713 line1\nline2");
  });

  it("should handle the first line", () => {
    const content = "first line\nsecond line";
    const result = markLineAsProcessed(content, 0);
    expect(result).toBe("\u2713 first line\nsecond line");
  });

  it("should handle the last line", () => {
    const content = "first\nsecond\nthird";
    const result = markLineAsProcessed(content, 2);
    expect(result).toBe("first\nsecond\n\u2713 third");
  });

  it("should throw RangeError for out-of-range index", () => {
    const content = "line0\nline1";
    expect(() => markLineAsProcessed(content, 5)).toThrow(RangeError);
    expect(() => markLineAsProcessed(content, -1)).toThrow(RangeError);
  });
});

describe("parseInbox edge cases", () => {
  it("should return empty array for empty string input", () => {
    const entries = parseInbox("");
    expect(entries).toEqual([]);
  });

  it("should return empty array when all lines are comments", () => {
    const entries = parseInbox("# comment\n# another");
    expect(entries).toEqual([]);
  });

  it("should skip processed and cancelled lines, keeping only active ones", () => {
    const content = "✓ done task\nfix bug @repo:app\nx cancelled";
    const entries = parseInbox(content);
    expect(entries).toHaveLength(1);
    expect(entries[0].description).toBe("fix bug");
    expect(entries[0].repo).toBe("app");
  });

  it("should handle Unicode characters in description and repo", () => {
    const content = "日本語タスク @repo:テスト";
    const entries = parseInbox(content);
    expect(entries).toHaveLength(1);
    expect(entries[0].description).toBe("日本語タスク");
    expect(entries[0].repo).toBe("テスト");
  });

  it("should trim trailing whitespace from lines before parsing", () => {
    const content = "fix bug @repo:app   ";
    const entries = parseInbox(content);
    expect(entries).toHaveLength(1);
    expect(entries[0].description).toBe("fix bug");
    expect(entries[0].repo).toBe("app");
  });
});

describe("markLineAsProcessed edge cases", () => {
  it("should throw RangeError for index equal to lines.length", () => {
    const content = "line0\nline1";
    expect(() => markLineAsProcessed(content, 2)).toThrow(RangeError);
  });

  it("should throw RangeError for very large index", () => {
    const content = "single line";
    expect(() => markLineAsProcessed(content, 999)).toThrow(RangeError);
  });

  it("should throw RangeError for negative index", () => {
    const content = "line0\nline1\nline2";
    expect(() => markLineAsProcessed(content, -100)).toThrow(RangeError);
  });
});

describe("parseObsidianInboxNote", () => {
  it("parses markdown body as original task text and frontmatter as hints", () => {
    const result = parseObsidianInboxNote(
      [
        "---",
        "source: obsidian-mobile",
        "boundary: work",
        "task_kind: harness",
        "executor_kind: ssh-pc",
        "repo: git@github.com:staticWagomU/airlock.git",
        "branch: agent/inbox-1",
        "title: Fix mobile bug",
        "---",
        "Fix the mobile login bug.",
      ].join("\n"),
      { sourcePath: "Agent/Inbox/fix-mobile.md" },
    );

    expect(result.ok).toBe(true);
    expect(result.note.sourcePath).toBe("Agent/Inbox/fix-mobile.md");
    expect(result.note.entry.raw).toBe("Fix the mobile login bug.");
    expect(result.note.entry.description).toBe("Fix the mobile login bug.");
    expect(result.note.entry.repo).toBe(
      "git@github.com:staticWagomU/airlock.git",
    );
    expect(result.note.hints).toMatchObject({
      boundaryHint: "work",
      branch: "agent/inbox-1",
      executorKind: "ssh-pc",
      repo: "git@github.com:staticWagomU/airlock.git",
      source: "obsidian-mobile",
      taskKind: "harness",
      title: "Fix mobile bug",
    });
  });

  it("sends invalid frontmatter to ambiguous parse result without losing body", () => {
    const result = parseObsidianInboxNote(
      ["---", "boundary: [", "---", "Do not lose this body."].join("\n"),
    );

    expect(result.ok).toBe(false);
    expect(result.note.hints.boundaryHint).toBe("ambiguous");
    expect(result.note.entry.raw).toBe("Do not lose this body.");
  });

  it("treats unknown boundary as ambiguous", () => {
    const result = parseObsidianInboxNote(
      ["---", "boundary: client", "---", "Review this"].join("\n"),
    );

    expect(result.ok).toBe(true);
    expect(result.note.hints.boundaryHint).toBe("ambiguous");
  });
});

describe("readObsidianInboxNotes", () => {
  it("reads markdown notes from a directory and skips processed notes by default", async () => {
    const dir = await mkdtemp(join(tmpdir(), "airlock-inbox-"));
    try {
      await writeFile(
        join(dir, "active.md"),
        ["---", "boundary: private", "---", "Active task"].join("\n"),
      );
      await writeFile(
        join(dir, "processed.md"),
        [
          "---",
          "boundary: work",
          "airlock_processed_at: 2026-05-01T00:00:00.000Z",
          "---",
          "Processed task",
        ].join("\n"),
      );
      await writeFile(join(dir, ".scratch.md"), "Hidden task");
      await writeFile(join(dir, "note.txt"), "Text task");

      const notes = await readObsidianInboxNotes(dir);

      expect(notes).toHaveLength(1);
      expect(notes[0].note.entry.raw).toBe("Active task");
      expect(notes[0].note.hints.boundaryHint).toBe("private");
    } finally {
      await rm(dir, { recursive: true, force: true });
    }
  });

  it("can include processed notes when requested", async () => {
    const dir = await mkdtemp(join(tmpdir(), "airlock-inbox-"));
    try {
      await writeFile(
        join(dir, "processed.md"),
        [
          "---",
          "airlock_processed_at: 2026-05-01T00:00:00.000Z",
          "---",
          "Processed task",
        ].join("\n"),
      );

      const notes = await readObsidianInboxNotes(dir, {
        includeProcessed: true,
      });

      expect(notes).toHaveLength(1);
      expect(notes[0].note.hints.processedAt).toBe("2026-05-01T00:00:00.000Z");
    } finally {
      await rm(dir, { recursive: true, force: true });
    }
  });

  it("marks a note as processed so future reads skip it", async () => {
    const dir = await mkdtemp(join(tmpdir(), "airlock-inbox-"));
    try {
      const filePath = join(dir, "active.md");
      await writeFile(
        filePath,
        ["---", "boundary: work", "---", "Active task"].join("\n"),
      );

      await markObsidianInboxNoteProcessed(
        filePath,
        "2026-05-01T00:00:00.000Z",
      );

      expect(await readObsidianInboxNotes(dir)).toHaveLength(0);
      const notes = await readObsidianInboxNotes(dir, {
        includeProcessed: true,
      });
      expect(notes[0].note.hints.processedAt).toBe("2026-05-01T00:00:00.000Z");
      expect(notes[0].note.entry.raw).toBe("Active task");
    } finally {
      await rm(dir, { recursive: true, force: true });
    }
  });

  it("rejects notes that change during the stable read window", async () => {
    const dir = await mkdtemp(join(tmpdir(), "airlock-inbox-"));
    try {
      const filePath = join(dir, "active.md");
      await writeFile(filePath, "First body");
      const reading = readObsidianInboxNotes(dir, { stableReadMs: 25 });
      await new Promise((resolve) => setTimeout(resolve, 5));
      await writeFile(filePath, "Second body");

      await expect(reading).rejects.toThrow("changed during stable read");
    } finally {
      await rm(dir, { recursive: true, force: true });
    }
  });
});
