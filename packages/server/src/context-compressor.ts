import type { AgentMessage, ContextCompressorConfig } from "@symphony/shared";

type CompressFn = (messages: AgentMessage[]) => Promise<string>;

const defaultCompressFn: CompressFn = async (messages) => {
  return messages
    .map((m) => `[${m.role}]: ${m.content}`)
    .join("\n")
    .slice(0, 2000);
};

const DEFAULT_CONFIG: ContextCompressorConfig = {
  compressThreshold: 80_000,
  maxContextSize: 100_000,
  keepRecentCount: 10,
};

export class ContextCompressor {
  private config: ContextCompressorConfig;
  private compressFn: CompressFn;

  constructor(
    config?: Partial<ContextCompressorConfig>,
    compressFn?: CompressFn,
  ) {
    this.config = { ...DEFAULT_CONFIG, ...config };
    this.compressFn = compressFn ?? defaultCompressFn;
  }

  /** 現在のコンテキストサイズ (全メッセージの content 文字数合計) */
  currentSize(messages: AgentMessage[]): number {
    return messages.reduce((sum, m) => sum + m.content.length, 0);
  }

  /** 圧縮が必要かどうか */
  needsCompression(messages: AgentMessage[]): boolean {
    return this.currentSize(messages) > this.config.compressThreshold;
  }

  /**
   * メッセージ配列がしきい値を超えたら圧縮する。
   * Yagi アルゴリズム:
   * 1. currentSize() で compressThreshold 超過を検知
   * 2. 最新 keepRecentCount 件を保持
   * 3. 残りを compressFn で要約させる
   * 4. サマリー(system) + "I understood"(assistant) + 最新メッセージ で再構成
   *
   * しきい値以下ならそのまま返す。
   */
  async compress(messages: AgentMessage[]): Promise<AgentMessage[]> {
    if (messages.length === 0) {
      return [];
    }

    if (!this.needsCompression(messages)) {
      return messages;
    }

    const keepCount = this.config.keepRecentCount;
    const recentMessages = keepCount === 0 ? [] : messages.slice(-keepCount);
    const olderMessages =
      keepCount === 0
        ? messages
        : messages.slice(0, messages.length - keepCount);

    let summary: string;
    try {
      summary = await this.compressFn(olderMessages);
    } catch {
      // compressFn が失敗した場合は安全側に倒して元のメッセージをそのまま返す
      return messages;
    }

    const summaryMessage: AgentMessage = {
      role: "system",
      content: summary,
    };

    const understoodMessage: AgentMessage = {
      role: "assistant",
      content: "I understood",
    };

    return [summaryMessage, understoodMessage, ...recentMessages];
  }
}
