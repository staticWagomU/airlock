import { describe, expect, it } from "vitest";
import {
  type ToolRegistryEntry,
  toolRegistryEntrySchema,
  toolSafetyClassSchema,
  BUILT_IN_TOOLS,
} from "../tool-registry.js";

describe("ToolRegistryEntry", () => {
  const validEntry: Omit<
    ToolRegistryEntry,
    | "safetyClass"
    | "canPatch"
    | "canTest"
    | "canExecuteCode"
    | "requiresNetwork"
    | "requiresFilesystem"
    | "requiresGit"
  > = {
    toolId: "my-tool",
    displayName: "My Tool",
  };

  it("should parse a valid ToolRegistryEntry successfully", () => {
    const result = toolRegistryEntrySchema.parse(validEntry);
    expect(result.toolId).toBe("my-tool");
    expect(result.displayName).toBe("My Tool");
  });

  it("should apply default safetyClass='safe'", () => {
    const result = toolRegistryEntrySchema.parse(validEntry);
    expect(result.safetyClass).toBe("safe");
  });

  it("should apply default boolean flags as false", () => {
    const result = toolRegistryEntrySchema.parse(validEntry);
    expect(result.canPatch).toBe(false);
    expect(result.canTest).toBe(false);
    expect(result.canExecuteCode).toBe(false);
    expect(result.requiresNetwork).toBe(false);
    expect(result.requiresFilesystem).toBe(false);
    expect(result.requiresGit).toBe(false);
  });

  it("should accept all safety class values", () => {
    for (const cls of ["safe", "unsafe", "destructive"] as const) {
      const result = toolSafetyClassSchema.parse(cls);
      expect(result).toBe(cls);
    }
  });

  it("should reject invalid safety class", () => {
    expect(() => toolSafetyClassSchema.parse("dangerous")).toThrow();
  });

  it("should reject missing required toolId", () => {
    expect(() =>
      toolRegistryEntrySchema.parse({ displayName: "My Tool" }),
    ).toThrow();
  });

  it("should reject missing required displayName", () => {
    expect(() =>
      toolRegistryEntrySchema.parse({ toolId: "my-tool" }),
    ).toThrow();
  });

  it("should reject empty toolId", () => {
    expect(() =>
      toolRegistryEntrySchema.parse({ ...validEntry, toolId: "" }),
    ).toThrow();
  });

  it("should accept optional description", () => {
    const result = toolRegistryEntrySchema.parse({
      ...validEntry,
      description: "A custom tool",
    });
    expect(result.description).toBe("A custom tool");
  });

  it("should accept full entry with all flags set", () => {
    const full = {
      ...validEntry,
      description: "Full tool",
      safetyClass: "destructive" as const,
      canPatch: true,
      canTest: true,
      canExecuteCode: true,
      requiresNetwork: true,
      requiresFilesystem: true,
      requiresGit: true,
    };
    const result = toolRegistryEntrySchema.parse(full);
    expect(result.safetyClass).toBe("destructive");
    expect(result.canPatch).toBe(true);
    expect(result.requiresGit).toBe(true);
  });
});

describe("BUILT_IN_TOOLS", () => {
  it("should have claude_code, codex, shell, tests entries", () => {
    expect(BUILT_IN_TOOLS).toHaveProperty("claude_code");
    expect(BUILT_IN_TOOLS).toHaveProperty("codex");
    expect(BUILT_IN_TOOLS).toHaveProperty("shell");
    expect(BUILT_IN_TOOLS).toHaveProperty("tests");
  });

  it("should have exactly 4 built-in tools", () => {
    expect(Object.keys(BUILT_IN_TOOLS)).toHaveLength(4);
  });

  describe("claude_code", () => {
    it("should have correct capabilities", () => {
      const tool = BUILT_IN_TOOLS.claude_code;
      expect(tool.toolId).toBe("claude_code");
      expect(tool.displayName).toBe("Claude Code");
      expect(tool.safetyClass).toBe("unsafe");
      expect(tool.canPatch).toBe(true);
      expect(tool.canTest).toBe(true);
      expect(tool.canExecuteCode).toBe(true);
      expect(tool.requiresNetwork).toBe(true);
      expect(tool.requiresFilesystem).toBe(true);
      expect(tool.requiresGit).toBe(true);
    });
  });

  describe("codex", () => {
    it("should have correct capabilities", () => {
      const tool = BUILT_IN_TOOLS.codex;
      expect(tool.toolId).toBe("codex");
      expect(tool.displayName).toBe("Codex CLI");
      expect(tool.safetyClass).toBe("unsafe");
      expect(tool.canPatch).toBe(true);
      expect(tool.requiresNetwork).toBe(true);
    });
  });

  describe("shell", () => {
    it("should be destructive safety class", () => {
      const tool = BUILT_IN_TOOLS.shell;
      expect(tool.safetyClass).toBe("destructive");
    });

    it("should not canPatch", () => {
      expect(BUILT_IN_TOOLS.shell.canPatch).toBe(false);
    });

    it("should require filesystem but not network or git", () => {
      const tool = BUILT_IN_TOOLS.shell;
      expect(tool.requiresFilesystem).toBe(true);
      expect(tool.requiresNetwork).toBe(false);
      expect(tool.requiresGit).toBe(false);
    });
  });

  describe("tests", () => {
    it("should be safe class", () => {
      expect(BUILT_IN_TOOLS.tests.safetyClass).toBe("safe");
    });

    it("should canTest and canExecuteCode", () => {
      const tool = BUILT_IN_TOOLS.tests;
      expect(tool.canTest).toBe(true);
      expect(tool.canExecuteCode).toBe(true);
    });

    it("should not canPatch", () => {
      expect(BUILT_IN_TOOLS.tests.canPatch).toBe(false);
    });

    it("should require filesystem but not network or git", () => {
      const tool = BUILT_IN_TOOLS.tests;
      expect(tool.requiresFilesystem).toBe(true);
      expect(tool.requiresNetwork).toBe(false);
      expect(tool.requiresGit).toBe(false);
    });
  });

  it("should validate all built-in tools against the schema", () => {
    for (const [key, tool] of Object.entries(BUILT_IN_TOOLS)) {
      expect(() => toolRegistryEntrySchema.parse(tool)).not.toThrow();
    }
  });
});
