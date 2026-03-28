import type { AgentMessage, ContextCompressorConfig } from "@symphony/shared";
import { describe, expect, it, vi } from "vitest";
import { ContextCompressor } from "../context-compressor.js";

const makeMessage = (overrides?: Partial<AgentMessage>): AgentMessage => ({
  role: "user",
  content: "Hello",
  ...overrides,
});

/** 指定文字数の content を持つメッセージを生成 */
const makeMessageWithSize = (
  size: number,
  overrides?: Partial<AgentMessage>,
): AgentMessage => ({
  role: "user",
  content: "x".repeat(size),
  ...overrides,
});

describe("ContextCompressor", () => {
  describe("currentSize", () => {
    it("should return total character count of all message contents", () => {
      const compressor = new ContextCompressor();
      const messages: AgentMessage[] = [
        makeMessage({ content: "abc" }),
        makeMessage({ content: "de" }),
        makeMessage({ content: "f" }),
      ];

      expect(compressor.currentSize(messages)).toBe(6);
    });
  });

  describe("needsCompression", () => {
    it("should return false when size is below threshold", () => {
      const compressor = new ContextCompressor({
        compressThreshold: 100,
      });
      const messages: AgentMessage[] = [
        makeMessage({ content: "x".repeat(50) }),
      ];

      expect(compressor.needsCompression(messages)).toBe(false);
    });

    it("should return true when size exceeds threshold", () => {
      const compressor = new ContextCompressor({
        compressThreshold: 100,
      });
      const messages: AgentMessage[] = [
        makeMessage({ content: "x".repeat(101) }),
      ];

      expect(compressor.needsCompression(messages)).toBe(true);
    });

    it("should return false when size exactly equals threshold", () => {
      const compressor = new ContextCompressor({
        compressThreshold: 100,
      });
      const messages: AgentMessage[] = [
        makeMessage({ content: "x".repeat(100) }),
      ];

      expect(compressor.needsCompression(messages)).toBe(false);
    });
  });

  describe("edge cases", () => {
    it("should keep all messages when count <= keepRecentCount even if over threshold (few large messages)", async () => {
      const config: Partial<ContextCompressorConfig> = {
        compressThreshold: 100,
        keepRecentCount: 5,
      };
      const compressor = new ContextCompressor(config);

      // 3 messages with large content (total 300 chars > threshold 100)
      // but count 3 <= keepRecentCount 5
      const messages: AgentMessage[] = [
        makeMessageWithSize(100, { role: "user" }),
        makeMessageWithSize(100, { role: "assistant" }),
        makeMessageWithSize(100, { role: "user" }),
      ];

      const result = await compressor.compress(messages);

      // All messages should be retained since keepRecentCount covers all
      // The result should be summary + "I understood" + all 3 messages
      // because compress is triggered (over threshold), but olderMessages is empty
      // when messages.length <= keepRecentCount, so summary is of empty array
      expect(result.length).toBe(5); // summary + understood + 3 original
      expect(result.slice(-3)).toEqual(messages);
    });

    it("should fallback to original messages when compressFn rejects", async () => {
      const failingCompressFn = vi
        .fn()
        .mockRejectedValue(new Error("LLM API failed"));

      const config: Partial<ContextCompressorConfig> = {
        compressThreshold: 100,
        keepRecentCount: 2,
      };
      const compressor = new ContextCompressor(config, failingCompressFn);

      const messages: AgentMessage[] = [];
      for (let i = 0; i < 10; i++) {
        messages.push(
          makeMessageWithSize(20, {
            role: i % 2 === 0 ? "user" : "assistant",
          }),
        );
      }

      const result = await compressor.compress(messages);

      // Should fallback to original messages instead of throwing
      expect(failingCompressFn).toHaveBeenCalledTimes(1);
      expect(result).toEqual(messages);
    });

    it("should compress all messages when keepRecentCount is 0", async () => {
      const config: Partial<ContextCompressorConfig> = {
        compressThreshold: 100,
        keepRecentCount: 0,
      };
      const compressor = new ContextCompressor(config);

      const messages: AgentMessage[] = [];
      for (let i = 0; i < 5; i++) {
        messages.push(
          makeMessageWithSize(30, {
            role: i % 2 === 0 ? "user" : "assistant",
          }),
        );
      }

      const result = await compressor.compress(messages);

      // All messages are compressed (none kept as recent)
      // Result should be: summary + "I understood" only
      expect(result).toHaveLength(2);
      expect(result[0].role).toBe("system");
      expect(result[1].role).toBe("assistant");
      expect(result[1].content).toBe("I understood");
    });

    it("should handle single message exceeding threshold", async () => {
      const config: Partial<ContextCompressorConfig> = {
        compressThreshold: 10,
        keepRecentCount: 1,
      };
      const compressor = new ContextCompressor(config);

      const messages: AgentMessage[] = [
        makeMessageWithSize(100, { role: "user" }),
      ];

      const result = await compressor.compress(messages);

      // 1 message with keepRecentCount=1: olderMessages is empty
      // Result should be: summary(of empty) + "I understood" + 1 recent
      expect(result).toHaveLength(3);
      expect(result[0].role).toBe("system");
      expect(result[1].role).toBe("assistant");
      expect(result[2]).toEqual(messages[0]);
    });
  });

  describe("compress", () => {
    it("should return messages as-is when below threshold", async () => {
      const compressor = new ContextCompressor({
        compressThreshold: 1000,
      });
      const messages: AgentMessage[] = [
        makeMessage({ content: "short message" }),
      ];

      const result = await compressor.compress(messages);
      expect(result).toEqual(messages);
    });

    it("should compress when messages exceed threshold", async () => {
      const config: Partial<ContextCompressorConfig> = {
        compressThreshold: 100,
        keepRecentCount: 2,
      };
      const compressor = new ContextCompressor(config);

      const messages: AgentMessage[] = [];
      for (let i = 0; i < 10; i++) {
        messages.push(
          makeMessage({
            content: `message-${i}-${"x".repeat(20)}`,
            role: i % 2 === 0 ? "user" : "assistant",
          }),
        );
      }

      const result = await compressor.compress(messages);
      expect(result.length).toBeLessThan(messages.length);
    });

    it("should keep the latest keepRecentCount messages", async () => {
      const config: Partial<ContextCompressorConfig> = {
        compressThreshold: 100,
        keepRecentCount: 3,
      };
      const compressor = new ContextCompressor(config);

      const messages: AgentMessage[] = [];
      for (let i = 0; i < 10; i++) {
        messages.push(
          makeMessage({
            content: `msg-${i}-${"y".repeat(20)}`,
            role: i % 2 === 0 ? "user" : "assistant",
          }),
        );
      }

      const result = await compressor.compress(messages);

      // 最新3件のメッセージが保持されている
      const lastThree = messages.slice(-3);
      const resultLastThree = result.slice(-3);
      expect(resultLastThree).toEqual(lastThree);
    });

    it("should have system role summary as the first message after compression", async () => {
      const config: Partial<ContextCompressorConfig> = {
        compressThreshold: 100,
        keepRecentCount: 2,
      };
      const compressor = new ContextCompressor(config);

      const messages: AgentMessage[] = [];
      for (let i = 0; i < 10; i++) {
        messages.push(
          makeMessageWithSize(20, {
            role: i % 2 === 0 ? "user" : "assistant",
          }),
        );
      }

      const result = await compressor.compress(messages);
      expect(result[0].role).toBe("system");
    });

    it('should include "I understood" assistant message after compression', async () => {
      const config: Partial<ContextCompressorConfig> = {
        compressThreshold: 100,
        keepRecentCount: 2,
      };
      const compressor = new ContextCompressor(config);

      const messages: AgentMessage[] = [];
      for (let i = 0; i < 10; i++) {
        messages.push(
          makeMessageWithSize(20, {
            role: i % 2 === 0 ? "user" : "assistant",
          }),
        );
      }

      const result = await compressor.compress(messages);
      expect(result[1].role).toBe("assistant");
      expect(result[1].content).toBe("I understood");
    });

    it("should return empty array as-is", async () => {
      const compressor = new ContextCompressor();
      const result = await compressor.compress([]);
      expect(result).toEqual([]);
    });

    it("should call custom compressFn when provided", async () => {
      const customCompressFn = vi
        .fn()
        .mockResolvedValue("Custom summary of conversation");

      const config: Partial<ContextCompressorConfig> = {
        compressThreshold: 100,
        keepRecentCount: 2,
      };
      const compressor = new ContextCompressor(config, customCompressFn);

      const messages: AgentMessage[] = [];
      for (let i = 0; i < 10; i++) {
        messages.push(
          makeMessageWithSize(20, {
            role: i % 2 === 0 ? "user" : "assistant",
          }),
        );
      }

      const result = await compressor.compress(messages);

      expect(customCompressFn).toHaveBeenCalledTimes(1);
      // compressFn は古いメッセージ（最新 keepRecentCount を除く）に対して呼ばれる
      expect(customCompressFn).toHaveBeenCalledWith(messages.slice(0, -2));
      expect(result[0].content).toBe("Custom summary of conversation");
    });

    it("should respect custom config values", async () => {
      const customConfig: Partial<ContextCompressorConfig> = {
        compressThreshold: 50,
        keepRecentCount: 1,
        maxContextSize: 200,
      };
      const compressor = new ContextCompressor(customConfig);

      // 50を超えるメッセージ群
      const messages: AgentMessage[] = [];
      for (let i = 0; i < 5; i++) {
        messages.push(
          makeMessageWithSize(20, {
            role: i % 2 === 0 ? "user" : "assistant",
          }),
        );
      }

      const result = await compressor.compress(messages);

      // keepRecentCount=1 なので最新1件 + summary + "I understood" = 3件
      expect(result).toHaveLength(3);
      // 最後のメッセージが保持されている
      expect(result[result.length - 1]).toEqual(messages[messages.length - 1]);
    });
  });
});
