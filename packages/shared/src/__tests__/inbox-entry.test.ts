import { describe, expect, it } from "vitest";
import { inboxEntrySchema, parseInboxLine } from "../inbox-entry.js";

describe("InboxEntry", () => {
  describe("parseInboxLine", () => {
    it("should parse line with repo and host tags", () => {
      const result = parseInboxLine("fix auth bug @repo:my-app @on:desktop");
      expect(result).toEqual({
        description: "fix auth bug",
        repo: "my-app",
        host: "desktop",
        mode: undefined,
        raw: "fix auth bug @repo:my-app @on:desktop",
      });
    });

    it("should parse line with repo and ai mode", () => {
      const result = parseInboxLine("add tests @repo:my-app @ai");
      expect(result).toEqual({
        description: "add tests",
        repo: "my-app",
        host: undefined,
        mode: "ai",
        raw: "add tests @repo:my-app @ai",
      });
    });

    it("should parse line with repo only", () => {
      const result = parseInboxLine("review UI changes @repo:frontend");
      expect(result).toEqual({
        description: "review UI changes",
        repo: "frontend",
        host: undefined,
        mode: undefined,
        raw: "review UI changes @repo:frontend",
      });
    });

    it("should parse line with all fields", () => {
      const result = parseInboxLine(
        "build iOS app @repo:ios-project @on:macbook @human",
      );
      expect(result).toEqual({
        description: "build iOS app",
        repo: "ios-project",
        host: "macbook",
        mode: "human",
        raw: "build iOS app @repo:ios-project @on:macbook @human",
      });
    });

    it("should parse line with no tags", () => {
      const result = parseInboxLine("simple task");
      expect(result).toEqual({
        description: "simple task",
        repo: undefined,
        host: undefined,
        mode: undefined,
        raw: "simple task",
      });
    });

    it("should preserve the raw line", () => {
      const line = "  something @repo:test  @ai  ";
      const result = parseInboxLine(line);
      expect(result.raw).toBe(line);
    });

    it("should handle tags-only line by returning empty description", () => {
      const result = parseInboxLine("@repo:app @ai");
      expect(result.repo).toBe("app");
      expect(result.mode).toBe("ai");
      expect(result.description).toBe("");
    });

    it("should use the last repo tag when duplicates exist", () => {
      const result = parseInboxLine("task @repo:a @repo:b");
      expect(result.repo).toBe("b");
      expect(result.description).toBe("task");
    });

    it("should ignore tags with empty values", () => {
      const result = parseInboxLine("task @repo: @on:");
      expect(result.repo).toBeUndefined();
      expect(result.host).toBeUndefined();
      expect(result.description).toBe("task");
    });

    it("should split tag value at space boundary", () => {
      const result = parseInboxLine("task @repo:my app");
      expect(result.repo).toBe("my");
      expect(result.description).toBe("task app");
    });

    it("should parse uppercase tags case-insensitively", () => {
      const result = parseInboxLine("task @REPO:app @AI");
      expect(result.repo).toBe("app");
      expect(result.mode).toBe("ai");
      expect(result.description).toBe("task");
    });
  });

  describe("inboxEntrySchema", () => {
    it("should validate a complete entry", () => {
      const entry = {
        description: "fix bug",
        repo: "my-app",
        host: "desktop",
        mode: "ai" as const,
        raw: "fix bug @repo:my-app @on:desktop @ai",
      };
      expect(inboxEntrySchema.parse(entry)).toEqual(entry);
    });

    it("should validate an entry with only required fields", () => {
      const entry = {
        description: "fix bug",
        raw: "fix bug",
      };
      expect(inboxEntrySchema.parse(entry)).toEqual(entry);
    });

    it("should reject empty description", () => {
      expect(() =>
        inboxEntrySchema.parse({ description: "", raw: "test" }),
      ).toThrow();
    });

    it("should reject invalid mode", () => {
      expect(() =>
        inboxEntrySchema.parse({
          description: "test",
          raw: "test",
          mode: "auto",
        }),
      ).toThrow();
    });
  });
});
