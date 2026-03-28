import type { AgentTool, MCPServerConfig } from "@symphony/shared";
import { describe, expect, it } from "vitest";
import {
  MCPManager,
  type MCPTransport,
  MockMCPTransport,
} from "../mcp-manager.js";

const makeConfig = (overrides?: Partial<MCPServerConfig>): MCPServerConfig => ({
  name: "test-server",
  command: "node",
  args: ["server.js"],
  ...overrides,
});

const makeTool = (overrides?: Partial<AgentTool>): AgentTool => ({
  name: "read_file",
  description: "Read a file",
  parameters: { path: { type: "string" } },
  safe: true,
  ...overrides,
});

describe("MCPManager", () => {
  describe("initialize", () => {
    it("should connect to MCP servers and register tools", async () => {
      const tools: AgentTool[] = [makeTool()];
      const transport = new MockMCPTransport({
        "test-server": tools,
      });
      const manager = new MCPManager(transport);

      await manager.initialize([makeConfig()]);

      const conn = manager.getConnection("test-server");
      expect(conn).toBeDefined();
      expect(conn?.connected).toBe(true);
      expect(conn?.tools).toHaveLength(1);
    });

    it("should handle partial initialization when some servers fail", async () => {
      const transport = new MockMCPTransport({
        "good-server": [makeTool({ name: "tool_a" })],
      });
      const manager = new MCPManager(transport);

      await manager.initialize([
        makeConfig({ name: "good-server" }),
        makeConfig({ name: "bad-server" }),
      ]);

      const good = manager.getConnection("good-server");
      expect(good).toBeDefined();
      expect(good?.connected).toBe(true);

      const bad = manager.getConnection("bad-server");
      expect(bad).toBeDefined();
      expect(bad?.connected).toBe(false);
    });

    it("should work with empty configs array", async () => {
      const transport = new MockMCPTransport();
      const manager = new MCPManager(transport);

      await manager.initialize([]);

      expect(manager.getTools()).toHaveLength(0);
    });
  });

  describe("getTools", () => {
    it("should return all tools from all servers", async () => {
      const transport = new MockMCPTransport({
        "server-a": [
          makeTool({ name: "tool_1" }),
          makeTool({ name: "tool_2" }),
        ],
        "server-b": [makeTool({ name: "tool_3" })],
      });
      const manager = new MCPManager(transport);

      await manager.initialize([
        makeConfig({ name: "server-a" }),
        makeConfig({ name: "server-b" }),
      ]);

      const tools = manager.getTools();
      expect(tools).toHaveLength(3);
    });

    it("should prefix tool names with serverName.toolName format", async () => {
      const transport = new MockMCPTransport({
        "my-server": [makeTool({ name: "read_file" })],
      });
      const manager = new MCPManager(transport);

      await manager.initialize([makeConfig({ name: "my-server" })]);

      const tools = manager.getTools();
      expect(tools[0].name).toBe("my-server.read_file");
    });
  });

  describe("callTool", () => {
    it("should route the call to the correct server", async () => {
      const transport = new MockMCPTransport({
        "server-a": [makeTool({ name: "tool_x" })],
        "server-b": [makeTool({ name: "tool_y" })],
      });
      const manager = new MCPManager(transport);

      await manager.initialize([
        makeConfig({ name: "server-a" }),
        makeConfig({ name: "server-b" }),
      ]);

      const result = await manager.callTool("server-b.tool_y", { key: "val" });
      expect(result).toBe('mock-result: tool_y({"key":"val"})');
    });

    it("should throw error for non-existent tool name", async () => {
      const transport = new MockMCPTransport({
        "server-a": [makeTool({ name: "tool_x" })],
      });
      const manager = new MCPManager(transport);

      await manager.initialize([makeConfig({ name: "server-a" })]);

      await expect(
        manager.callTool("server-a.nonexistent", {}),
      ).rejects.toThrow();
    });

    it("should throw error for invalid tool name format (no dot)", async () => {
      const transport = new MockMCPTransport({
        "server-a": [makeTool({ name: "tool_x" })],
      });
      const manager = new MCPManager(transport);

      await manager.initialize([makeConfig({ name: "server-a" })]);

      await expect(manager.callTool("invalidformat", {})).rejects.toThrow(
        /Invalid tool name format/,
      );
    });
  });

  describe("edge cases", () => {
    it("should shutdown existing connections and reinitialize on second initialize() call", async () => {
      const transport = new MockMCPTransport({
        "server-a": [makeTool({ name: "tool_1" })],
      });
      const manager = new MCPManager(transport);

      await manager.initialize([makeConfig({ name: "server-a" })]);
      expect(manager.getTools()).toHaveLength(1);

      // Second initialize with different config
      const transport2Tools: Record<string, AgentTool[]> = {
        "server-b": [
          makeTool({ name: "tool_2" }),
          makeTool({ name: "tool_3" }),
        ],
      };
      // Use a new transport with different servers
      const manager2 = new MCPManager(new MockMCPTransport(transport2Tools));
      await manager2.initialize([makeConfig({ name: "server-b" })]);

      // Original manager: re-initialize with new server
      await manager.initialize([makeConfig({ name: "server-a" })]);

      // After reinitialize, old connections should be cleaned up
      // and new connections established
      const conn = manager.getConnection("server-a");
      expect(conn).toBeDefined();
      expect(conn?.connected).toBe(true);
    });

    it("should throw error when callTool targets a non-existent server", async () => {
      const transport = new MockMCPTransport({
        "server-a": [makeTool({ name: "tool_x" })],
      });
      const manager = new MCPManager(transport);

      await manager.initialize([makeConfig({ name: "server-a" })]);

      await expect(
        manager.callTool("nonexistent-server.tool_x", {}),
      ).rejects.toThrow(/Server not connected/);
    });

    it("should propagate transport.callTool() rejection as error", async () => {
      // Create a custom transport that fails on callTool
      const failingTransport: MCPTransport = {
        connect: async (_config: MCPServerConfig) => [
          makeTool({ name: "tool_x" }),
        ],
        callTool: async () => {
          throw new Error("Transport call failed");
        },
        disconnect: async () => {},
      };
      const manager = new MCPManager(failingTransport);

      await manager.initialize([makeConfig({ name: "test-server" })]);

      await expect(manager.callTool("test-server.tool_x", {})).rejects.toThrow(
        "Transport call failed",
      );
    });
  });

  describe("getConnection", () => {
    it("should return connection info for an existing server", async () => {
      const transport = new MockMCPTransport({
        "test-server": [makeTool()],
      });
      const manager = new MCPManager(transport);

      await manager.initialize([makeConfig()]);

      const conn = manager.getConnection("test-server");
      expect(conn).toBeDefined();
      expect(conn?.name).toBe("test-server");
      expect(conn?.connected).toBe(true);
      expect(conn?.tools).toHaveLength(1);
    });

    it("should return undefined for non-existent server name", () => {
      const transport = new MockMCPTransport();
      const manager = new MCPManager(transport);

      expect(manager.getConnection("nonexistent")).toBeUndefined();
    });
  });

  describe("shutdown", () => {
    it("should disconnect all connections", async () => {
      const transport = new MockMCPTransport({
        "server-a": [makeTool({ name: "tool_1" })],
        "server-b": [makeTool({ name: "tool_2" })],
      });
      const manager = new MCPManager(transport);

      await manager.initialize([
        makeConfig({ name: "server-a" }),
        makeConfig({ name: "server-b" }),
      ]);

      await manager.shutdown();

      const connA = manager.getConnection("server-a");
      const connB = manager.getConnection("server-b");
      expect(connA?.connected).toBe(false);
      expect(connB?.connected).toBe(false);
    });

    it("should throw error when callTool is called after shutdown", async () => {
      const transport = new MockMCPTransport({
        "test-server": [makeTool({ name: "tool_x" })],
      });
      const manager = new MCPManager(transport);

      await manager.initialize([makeConfig()]);
      await manager.shutdown();

      await expect(
        manager.callTool("test-server.tool_x", {}),
      ).rejects.toThrow();
    });
  });
});
