// ToolRegistryEntry: capability-aware tool definition
// Replaces the fixed ExecutorTool enum with a rich registry

import { z } from "zod";

export const toolSafetyClassSchema = z.enum(["safe", "unsafe", "destructive"]);
export type ToolSafetyClass = z.infer<typeof toolSafetyClassSchema>;

export const toolRegistryEntrySchema = z.object({
  toolId: z.string().min(1),
  displayName: z.string().min(1),
  description: z.string().optional(),
  safetyClass: toolSafetyClassSchema.default("safe"),
  // Capability flags
  canPatch: z.boolean().default(false),
  canTest: z.boolean().default(false),
  canExecuteCode: z.boolean().default(false),
  // Resource requirements (what the tool needs to function)
  requiresNetwork: z.boolean().default(false),
  requiresFilesystem: z.boolean().default(false),
  requiresGit: z.boolean().default(false),
});

export type ToolRegistryEntry = z.infer<typeof toolRegistryEntrySchema>;

// Built-in tool definitions (replaces ExecutorTool enum values with rich entries)
export const BUILT_IN_TOOLS: Record<string, ToolRegistryEntry> = {
  claude_code: {
    toolId: "claude_code",
    displayName: "Claude Code",
    safetyClass: "unsafe",
    canPatch: true,
    canTest: true,
    canExecuteCode: true,
    requiresNetwork: true,
    requiresFilesystem: true,
    requiresGit: true,
  },
  codex: {
    toolId: "codex",
    displayName: "Codex CLI",
    safetyClass: "unsafe",
    canPatch: true,
    canTest: true,
    canExecuteCode: true,
    requiresNetwork: true,
    requiresFilesystem: true,
    requiresGit: true,
  },
  shell: {
    toolId: "shell",
    displayName: "Shell",
    safetyClass: "destructive",
    canPatch: false,
    canTest: true,
    canExecuteCode: true,
    requiresNetwork: false,
    requiresFilesystem: true,
    requiresGit: false,
  },
  tests: {
    toolId: "tests",
    displayName: "Test Runner",
    safetyClass: "safe",
    canPatch: false,
    canTest: true,
    canExecuteCode: true,
    requiresNetwork: false,
    requiresFilesystem: true,
    requiresGit: false,
  },
};
