import type {
  AgentTool,
  ExecutorTool,
  MemoryEntry,
  MemoryStore,
  TaskPacketPermissions,
  TaskPacketTools,
} from "@symphony/shared";
import { describe, expect, it, vi } from "vitest";
import { InMemoryAmbientStore } from "../ambient-store.js";
import {
  createMemoryTools,
  createSubAgentTools,
  filterToolsByPacket,
  type RunnableAgentTool,
} from "../built-in-tools.js";
import type { SubAgentManager } from "../sub-agent-manager.js";

// Helper: create a mock MemoryStore
function createMockMemoryStore(): MemoryStore {
  return {
    save: vi.fn(),
    get: vi.fn(),
    delete: vi.fn(),
    list: vi.fn().mockReturnValue([]),
    toMarkdown: vi.fn().mockReturnValue(""),
  };
}

// Helper: create a mock SubAgentManager
function createMockSubAgentManager(): SubAgentManager {
  return {
    spawn: vi.fn().mockResolvedValue("sa-1"),
    getResult: vi.fn(),
    list: vi.fn().mockReturnValue([]),
    runningCount: vi.fn().mockReturnValue(0),
    cleanup: vi.fn(),
    dispose: vi.fn(),
  } as unknown as SubAgentManager;
}

describe("createMemoryTools", () => {
  it("should return 4 tools", () => {
    const store = createMockMemoryStore();
    const tools = createMemoryTools(store);
    expect(tools).toHaveLength(4);
    expect(tools.map((t) => t.name)).toEqual([
      "memory_save",
      "memory_get",
      "memory_list",
      "memory_delete",
    ]);
  });

  it("memory_save should call memoryStore.save()", async () => {
    const store = createMockMemoryStore();
    const tools = createMemoryTools(store);
    const saveTool = tools.find(
      (t) => t.name === "memory_save",
    ) as RunnableAgentTool;

    const result = await saveTool.run(
      JSON.stringify({ key: "foo", value: "bar" }),
    );

    expect(result).toBe("Saved: foo");
    expect(store.save).toHaveBeenCalledTimes(1);
    const call = (store.save as ReturnType<typeof vi.fn>).mock
      .calls[0][0] as MemoryEntry;
    expect(call.key).toBe("foo");
    expect(call.value).toBe("bar");
    expect(call.createdAt).toBeTypeOf("number");
    expect(call.updatedAt).toBeTypeOf("number");
  });

  it("memory_get should call memoryStore.get() and return value", async () => {
    const store = createMockMemoryStore();
    (store.get as ReturnType<typeof vi.fn>).mockReturnValue({
      key: "foo",
      value: "bar",
      createdAt: 1000,
      updatedAt: 1000,
    } satisfies MemoryEntry);

    const tools = createMemoryTools(store);
    const getTool = tools.find(
      (t) => t.name === "memory_get",
    ) as RunnableAgentTool;

    const result = await getTool.run(JSON.stringify({ key: "foo" }));
    expect(result).toBe("bar");
    expect(store.get).toHaveBeenCalledWith("foo");
  });

  it("memory_get should return 'Key not found' when key does not exist", async () => {
    const store = createMockMemoryStore();
    (store.get as ReturnType<typeof vi.fn>).mockReturnValue(undefined);

    const tools = createMemoryTools(store);
    const getTool = tools.find(
      (t) => t.name === "memory_get",
    ) as RunnableAgentTool;

    const result = await getTool.run(JSON.stringify({ key: "missing" }));
    expect(result).toBe("Key not found");
  });

  it("memory_list should call memoryStore.list() and return keys as JSON", async () => {
    const store = createMockMemoryStore();
    (store.list as ReturnType<typeof vi.fn>).mockReturnValue([
      { key: "a", value: "1", createdAt: 1, updatedAt: 1 },
      { key: "b", value: "2", createdAt: 2, updatedAt: 2 },
    ] satisfies MemoryEntry[]);

    const tools = createMemoryTools(store);
    const listTool = tools.find(
      (t) => t.name === "memory_list",
    ) as RunnableAgentTool;

    const result = await listTool.run("{}");
    expect(result).toBe(JSON.stringify(["a", "b"]));
    expect(store.list).toHaveBeenCalledTimes(1);
  });

  it("memory_delete should call memoryStore.delete() and return success", async () => {
    const store = createMockMemoryStore();
    (store.delete as ReturnType<typeof vi.fn>).mockReturnValue(true);

    const tools = createMemoryTools(store);
    const deleteTool = tools.find(
      (t) => t.name === "memory_delete",
    ) as RunnableAgentTool;

    const result = await deleteTool.run(JSON.stringify({ key: "foo" }));
    expect(result).toBe("Deleted: foo");
    expect(store.delete).toHaveBeenCalledWith("foo");
  });

  it("memory_delete should return 'Key not found' when key does not exist", async () => {
    const store = createMockMemoryStore();
    (store.delete as ReturnType<typeof vi.fn>).mockReturnValue(false);

    const tools = createMemoryTools(store);
    const deleteTool = tools.find(
      (t) => t.name === "memory_delete",
    ) as RunnableAgentTool;

    const result = await deleteTool.run(JSON.stringify({ key: "missing" }));
    expect(result).toBe("Key not found");
  });

  describe("ambient bridge integration", () => {
    it("memory_save should sync to ambient store when bridge is configured", async () => {
      const store = createMockMemoryStore();
      const ambientStore = new InMemoryAmbientStore();
      const tools = createMemoryTools(store, {
        ambientStore,
        boundary: "work",
      });
      const saveTool = tools.find(
        (t) => t.name === "memory_save",
      ) as RunnableAgentTool;

      await saveTool.run(
        JSON.stringify({ key: "test-bridge", value: "テストブリッジの値が確認できる" }),
      );

      expect(store.save).toHaveBeenCalledTimes(1);
      const stmEntries = ambientStore.listShortTermMemory("work");
      expect(stmEntries).toHaveLength(1);
      expect(stmEntries[0].content).toBe("テストブリッジの値が確認できる");
      expect(stmEntries[0].boundary).toBe("work");
    });

    it("memory_save should work without bridge (backwards compatible)", async () => {
      const store = createMockMemoryStore();
      const tools = createMemoryTools(store);
      const saveTool = tools.find(
        (t) => t.name === "memory_save",
      ) as RunnableAgentTool;

      const result = await saveTool.run(
        JSON.stringify({ key: "no-bridge", value: "ブリッジなしでも問題なく動作する" }),
      );

      expect(result).toBe("Saved: no-bridge");
      expect(store.save).toHaveBeenCalledTimes(1);
    });
  });

  describe("edge cases", () => {
    it("memory_save should return error message when args is invalid JSON", async () => {
      const store = createMockMemoryStore();
      const tools = createMemoryTools(store);
      const saveTool = tools.find(
        (t) => t.name === "memory_save",
      ) as RunnableAgentTool;

      // Should not throw — should return error message as tool result
      const result = await saveTool.run("not valid json {{{");
      expect(result).toContain("Error");
      expect(store.save).not.toHaveBeenCalled();
    });

    it("memory_get should return 'Key not found' for non-existent key", async () => {
      const store = createMockMemoryStore();
      (store.get as ReturnType<typeof vi.fn>).mockReturnValue(undefined);

      const tools = createMemoryTools(store);
      const getTool = tools.find(
        (t) => t.name === "memory_get",
      ) as RunnableAgentTool;

      const result = await getTool.run(JSON.stringify({ key: "nonexistent" }));
      expect(result).toBe("Key not found");
    });
  });
});

describe("createSubAgentTools", () => {
  it("should return 2 tools", () => {
    const manager = createMockSubAgentManager();
    const tools = createSubAgentTools(manager);
    expect(tools).toHaveLength(2);
    expect(tools.map((t) => t.name)).toEqual([
      "sub_agent",
      "get_sub_agent_result",
    ]);
  });

  it("sub_agent should call subAgentManager.spawn()", async () => {
    const manager = createMockSubAgentManager();
    const tools = createSubAgentTools(manager);
    const spawnTool = tools.find(
      (t) => t.name === "sub_agent",
    ) as RunnableAgentTool;

    const result = await spawnTool.run(
      JSON.stringify({ parent_task_id: "task-1", prompt: "do something" }),
    );

    expect(result).toBe("Sub-agent spawned: sa-1");
    expect(manager.spawn).toHaveBeenCalledWith("task-1", "do something");
  });

  it("get_sub_agent_result should call subAgentManager.getResult()", async () => {
    const manager = createMockSubAgentManager();
    const mockResult = {
      id: "sa-1",
      parentTaskId: "task-1",
      prompt: "do something",
      status: "completed" as const,
      result: "done",
      startedAt: "2026-01-01T00:00:00.000Z",
      completedAt: "2026-01-01T00:01:00.000Z",
    };
    (manager.getResult as ReturnType<typeof vi.fn>).mockReturnValue(mockResult);

    const tools = createSubAgentTools(manager);
    const getResultTool = tools.find(
      (t) => t.name === "get_sub_agent_result",
    ) as RunnableAgentTool;

    const result = await getResultTool.run(JSON.stringify({ task_id: "sa-1" }));
    expect(result).toBe(JSON.stringify(mockResult));
    expect(manager.getResult).toHaveBeenCalledWith("sa-1");
  });

  it("get_sub_agent_result should return 'Sub-agent not found' for unknown id", async () => {
    const manager = createMockSubAgentManager();
    (manager.getResult as ReturnType<typeof vi.fn>).mockReturnValue(undefined);

    const tools = createSubAgentTools(manager);
    const getResultTool = tools.find(
      (t) => t.name === "get_sub_agent_result",
    ) as RunnableAgentTool;

    const result = await getResultTool.run(
      JSON.stringify({ task_id: "sa-999" }),
    );
    expect(result).toBe("Sub-agent not found");
  });

  describe("edge cases", () => {
    it("sub_agent should return error message when spawn throws", async () => {
      const manager = createMockSubAgentManager();
      (manager.spawn as ReturnType<typeof vi.fn>).mockRejectedValue(
        new Error("Max concurrent reached"),
      );

      const tools = createSubAgentTools(manager);
      const spawnTool = tools.find(
        (t) => t.name === "sub_agent",
      ) as RunnableAgentTool;

      // Should not throw — should return error message as tool result
      const result = await spawnTool.run(
        JSON.stringify({ parent_task_id: "task-1", prompt: "do something" }),
      );
      expect(result).toContain("Error");
      expect(result).toContain("Max concurrent reached");
    });

    it("sub_agent should return error message when args is invalid JSON", async () => {
      const manager = createMockSubAgentManager();
      const tools = createSubAgentTools(manager);
      const spawnTool = tools.find(
        (t) => t.name === "sub_agent",
      ) as RunnableAgentTool;

      const result = await spawnTool.run("invalid json");
      expect(result).toContain("Error");
    });
  });
});

// ---------- filterToolsByPacket ----------

function makePermissions(
  overrides: Partial<TaskPacketPermissions> = {},
): TaskPacketPermissions {
  return {
    filesystem: "workspace_write",
    network: "normal",
    git: "branch_write",
    externalComms: "forbidden",
    ...overrides,
  };
}

function makeTools(allow: ExecutorTool[]): TaskPacketTools {
  return { allow };
}

function makeTool(name: string): AgentTool {
  return { name, description: `Tool ${name}`, parameters: {}, safe: true };
}

describe("filterToolsByPacket", () => {
  it("should filter tools to only those in the allow list", () => {
    const available = [
      makeTool("claude_code"),
      makeTool("codex"),
      makeTool("shell"),
      makeTool("tests"),
    ];
    const filtered = filterToolsByPacket(
      available,
      makePermissions(),
      makeTools(["claude_code", "tests"]),
    );
    expect(filtered.map((t) => t.name)).toEqual(["claude_code", "tests"]);
  });

  it("should return all tools when allow list is empty", () => {
    const available = [makeTool("claude_code"), makeTool("shell")];
    const filtered = filterToolsByPacket(
      available,
      makePermissions(),
      makeTools([]),
    );
    expect(filtered).toHaveLength(2);
  });

  it("should return empty array when no tools match", () => {
    const available = [makeTool("claude_code"), makeTool("shell")];
    const filtered = filterToolsByPacket(
      available,
      makePermissions(),
      makeTools(["tests"]),
    );
    expect(filtered).toHaveLength(0);
  });
});
