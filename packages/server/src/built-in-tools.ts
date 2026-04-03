import type { AgentTool, Boundary, MemoryStore } from "@symphony/shared";
import type { AmbientStore } from "./ambient-store.js";
import { syncMemoryEntryToAmbient } from "./memory-bridge.js";
import type { SubAgentManager } from "./sub-agent-manager.js";

// Re-export for backward compatibility and convenience
export { filterToolsByPacket } from "./permission-guard.js";

/**
 * Optional config for bridging memory_save to the ambient memory system.
 */
export type MemoryBridgeConfig = {
  ambientStore: AmbientStore;
  boundary: Boundary;
};

/**
 * AgentTool に run 関数を付加した型。
 * shared の AgentTool 型には run がないため、Built-in Tools 内でローカルに拡張する。
 */
export type RunnableAgentTool = AgentTool & {
  run: (args: string) => Promise<string>;
};

/** エラーオブジェクトからメッセージ文字列を取り出すヘルパー */
function toErrorMessage(e: unknown): string {
  return e instanceof Error ? e.message : String(e);
}

/**
 * MemoryStore を操作する Built-in Tools を生成する。
 * memory_save, memory_get, memory_list, memory_delete の 4 つ。
 */
export function createMemoryTools(
  memoryStore: MemoryStore,
  bridgeConfig?: MemoryBridgeConfig,
): RunnableAgentTool[] {
  return [
    {
      name: "memory_save",
      description: "Save a key-value pair to persistent memory",
      parameters: {
        type: "object",
        properties: {
          key: { type: "string" },
          value: { type: "string" },
        },
        required: ["key", "value"],
      },
      safe: true,
      run: async (args: string) => {
        try {
          const { key, value } = JSON.parse(args);
          const now = Date.now();
          const entry = {
            key,
            value,
            createdAt: now,
            updatedAt: now,
          };
          memoryStore.save(entry);

          if (bridgeConfig) {
            syncMemoryEntryToAmbient(
              entry,
              bridgeConfig.ambientStore,
              bridgeConfig.boundary,
            );
          }

          return `Saved: ${key}`;
        } catch (e: unknown) {
          return `Error: ${toErrorMessage(e)}`;
        }
      },
    },
    {
      name: "memory_get",
      description: "Retrieve a value from persistent memory by key",
      parameters: {
        type: "object",
        properties: {
          key: { type: "string" },
        },
        required: ["key"],
      },
      safe: true,
      run: async (args: string) => {
        const { key } = JSON.parse(args);
        const entry = memoryStore.get(key);
        return entry ? entry.value : "Key not found";
      },
    },
    {
      name: "memory_list",
      description: "List all keys in persistent memory",
      parameters: {
        type: "object",
        properties: {},
      },
      safe: true,
      run: async (_args: string) => {
        const entries = memoryStore.list();
        const keys = entries.map((e) => e.key);
        return JSON.stringify(keys);
      },
    },
    {
      name: "memory_delete",
      description: "Delete a key from persistent memory",
      parameters: {
        type: "object",
        properties: {
          key: { type: "string" },
        },
        required: ["key"],
      },
      safe: false,
      run: async (args: string) => {
        const { key } = JSON.parse(args);
        const deleted = memoryStore.delete(key);
        return deleted ? `Deleted: ${key}` : "Key not found";
      },
    },
  ];
}

/**
 * SubAgentManager を操作する Built-in Tools を生成する。
 * sub_agent, get_sub_agent_result の 2 つ。
 */
export function createSubAgentTools(
  subAgentManager: SubAgentManager,
): RunnableAgentTool[] {
  return [
    {
      name: "sub_agent",
      description: "Spawn a sub-agent to handle a subtask asynchronously",
      parameters: {
        type: "object",
        properties: {
          parent_task_id: { type: "string" },
          prompt: { type: "string" },
        },
        required: ["parent_task_id", "prompt"],
      },
      safe: false,
      run: async (args: string) => {
        try {
          const { parent_task_id, prompt } = JSON.parse(args);
          const id = await subAgentManager.spawn(parent_task_id, prompt);
          return `Sub-agent spawned: ${id}`;
        } catch (e: unknown) {
          return `Error: ${toErrorMessage(e)}`;
        }
      },
    },
    {
      name: "get_sub_agent_result",
      description: "Get the result of a previously spawned sub-agent",
      parameters: {
        type: "object",
        properties: {
          task_id: { type: "string" },
        },
        required: ["task_id"],
      },
      safe: true,
      run: async (args: string) => {
        const { task_id } = JSON.parse(args);
        const result = subAgentManager.getResult(task_id);
        if (!result) return "Sub-agent not found";
        return JSON.stringify(result);
      },
    },
  ];
}

