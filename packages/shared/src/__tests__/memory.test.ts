import { describe, expect, it } from "vitest";
import { memoryEntrySchema, memoryFilterSchema } from "../memory.js";

describe("Memory schemas", () => {
  describe("memoryEntrySchema", () => {
    const now = Date.now();
    const validEntry = {
      key: "project/symphony/architecture",
      value: "pnpm monorepo with 5 packages",
      repo: "symphony-github",
      tags: ["architecture", "setup"],
      createdAt: now,
      updatedAt: now,
    };

    it("should validate a complete entry", () => {
      expect(memoryEntrySchema.parse(validEntry)).toEqual(validEntry);
    });

    it("should validate entry without optional fields", () => {
      const minimal = {
        key: "some-key",
        value: "some-value",
        createdAt: now,
        updatedAt: now,
      };
      const result = memoryEntrySchema.parse(minimal);
      expect(result.key).toBe("some-key");
      expect(result.value).toBe("some-value");
      expect(result.repo).toBeUndefined();
      expect(result.tags).toBeUndefined();
    });

    it("should reject empty key", () => {
      expect(() =>
        memoryEntrySchema.parse({ ...validEntry, key: "" }),
      ).toThrow();
    });

    it("should reject empty value", () => {
      expect(() =>
        memoryEntrySchema.parse({ ...validEntry, value: "" }),
      ).toThrow();
    });

    it("should reject missing key", () => {
      const { key: _, ...withoutKey } = validEntry;
      expect(() => memoryEntrySchema.parse(withoutKey)).toThrow();
    });

    it("should reject missing value", () => {
      const { value: _, ...withoutValue } = validEntry;
      expect(() => memoryEntrySchema.parse(withoutValue)).toThrow();
    });

    it("should reject missing createdAt", () => {
      const { createdAt: _, ...withoutCreatedAt } = validEntry;
      expect(() => memoryEntrySchema.parse(withoutCreatedAt)).toThrow();
    });

    it("should reject missing updatedAt", () => {
      const { updatedAt: _, ...withoutUpdatedAt } = validEntry;
      expect(() => memoryEntrySchema.parse(withoutUpdatedAt)).toThrow();
    });

    it("should reject negative timestamps", () => {
      expect(() =>
        memoryEntrySchema.parse({ ...validEntry, createdAt: -1 }),
      ).toThrow();
    });

    it("should accept zero timestamp", () => {
      const entry = { ...validEntry, createdAt: 0, updatedAt: 0 };
      expect(memoryEntrySchema.parse(entry)).toEqual(entry);
    });

    it("should accept empty tags array", () => {
      const entry = { ...validEntry, tags: [] };
      expect(memoryEntrySchema.parse(entry)).toEqual(entry);
    });

    it("should accept entry with repo but no tags", () => {
      const { tags: _, ...withoutTags } = validEntry;
      expect(memoryEntrySchema.parse(withoutTags)).toEqual(withoutTags);
    });

    it("should accept entry with tags but no repo", () => {
      const { repo: _, ...withoutRepo } = validEntry;
      expect(memoryEntrySchema.parse(withoutRepo)).toEqual(withoutRepo);
    });
  });

  describe("memoryFilterSchema", () => {
    it("should validate filter with repo", () => {
      const filter = { repo: "symphony-github" };
      expect(memoryFilterSchema.parse(filter)).toEqual(filter);
    });

    it("should validate filter with tags", () => {
      const filter = { tags: ["architecture", "setup"] };
      expect(memoryFilterSchema.parse(filter)).toEqual(filter);
    });

    it("should validate filter with both repo and tags", () => {
      const filter = { repo: "symphony-github", tags: ["architecture"] };
      expect(memoryFilterSchema.parse(filter)).toEqual(filter);
    });

    it("should validate empty filter", () => {
      expect(memoryFilterSchema.parse({})).toEqual({});
    });

    it("should accept undefined fields", () => {
      const filter = { repo: undefined, tags: undefined };
      const result = memoryFilterSchema.parse(filter);
      expect(result.repo).toBeUndefined();
      expect(result.tags).toBeUndefined();
    });

    it("should accept empty tags array in filter", () => {
      const filter = { tags: [] };
      expect(memoryFilterSchema.parse(filter)).toEqual(filter);
    });
  });
});
