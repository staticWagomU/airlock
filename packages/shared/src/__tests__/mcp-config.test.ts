import { describe, expect, it } from "vitest";
import { mcpServerConfigSchema } from "../mcp-config.js";

describe("MCPConfig schemas", () => {
  describe("mcpServerConfigSchema", () => {
    const validConfig = {
      name: "filesystem",
      command: "npx",
      args: ["-y", "@modelcontextprotocol/server-filesystem"],
    };

    it("should validate a minimal valid config", () => {
      expect(mcpServerConfigSchema.parse(validConfig)).toEqual(validConfig);
    });

    it("should validate a config with env", () => {
      const withEnv = {
        ...validConfig,
        env: { HOME: "/home/user", NODE_ENV: "production" },
      };
      expect(mcpServerConfigSchema.parse(withEnv)).toEqual(withEnv);
    });

    it("should validate a config with empty args", () => {
      const emptyArgs = { ...validConfig, args: [] };
      expect(mcpServerConfigSchema.parse(emptyArgs)).toEqual(emptyArgs);
    });

    it("should validate a config with empty env", () => {
      const emptyEnv = { ...validConfig, env: {} };
      expect(mcpServerConfigSchema.parse(emptyEnv)).toEqual(emptyEnv);
    });

    it("should accept config without optional env", () => {
      const result = mcpServerConfigSchema.parse(validConfig);
      expect(result.env).toBeUndefined();
    });

    it("should reject empty name", () => {
      expect(() =>
        mcpServerConfigSchema.parse({ ...validConfig, name: "" }),
      ).toThrow();
    });

    it("should reject empty command", () => {
      expect(() =>
        mcpServerConfigSchema.parse({ ...validConfig, command: "" }),
      ).toThrow();
    });

    it("should reject missing required fields", () => {
      expect(() => mcpServerConfigSchema.parse({})).toThrow();
    });

    it("should reject missing args", () => {
      const { args: _, ...noArgs } = validConfig;
      expect(() => mcpServerConfigSchema.parse(noArgs)).toThrow();
    });

    it("should reject non-string env values", () => {
      expect(() =>
        mcpServerConfigSchema.parse({
          ...validConfig,
          env: { KEY: 123 },
        }),
      ).toThrow();
    });

    it("should reject non-string args elements", () => {
      expect(() =>
        mcpServerConfigSchema.parse({
          ...validConfig,
          args: [1, 2, 3],
        }),
      ).toThrow();
    });
  });
});
