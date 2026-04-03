import { platform } from "node:os";
import type { AgentTool, MemoryStore, TaskMarkdown } from "@symphony/shared";
import { renderPrompt } from "./workflow-loader.js";

interface PromptContext extends Record<string, unknown> {
  task: TaskMarkdown;
  attempt: number | null;
  memory: string;
  environment: {
    os: string;
    shell: string;
    workingDir: string;
  };
  available_tools: string[];
}

export interface PromptBuildOptions {
  availableTools?: string[];
}

export class PromptBuilder {
  private memoryStore?: MemoryStore;
  private tools: AgentTool[];

  constructor(options?: { memoryStore?: MemoryStore; tools?: AgentTool[] }) {
    this.memoryStore = options?.memoryStore;
    this.tools = options?.tools ? [...options.tools] : [];
  }

  /**
   * タスクとワークフローテンプレートからプロンプトをビルドする。
   * 1. MemoryStore.toMarkdown() でメモリ取得
   * 2. 環境情報を収集 (os.platform(), process.env.SHELL, workspace)
   * 3. ツール名一覧を構築
   * 4. PromptContext を組み立てて renderPrompt() に渡す
   */
  async build(
    task: TaskMarkdown,
    template: string,
    attempt?: number,
    options?: PromptBuildOptions,
  ): Promise<string> {
    let memory = "";
    if (this.memoryStore) {
      try {
        memory = this.memoryStore.toMarkdown();
      } catch {
        // toMarkdown() が失敗しても プロンプト生成は止めない
        memory = "";
      }
    }

    const environment = {
      os: platform(),
      shell: process.env.SHELL ?? "",
      workingDir: task.workspace,
    };

    const availableTools = options?.availableTools ?? this.tools.map((t) => t.name);

    const context: PromptContext = {
      task,
      attempt: attempt ?? null,
      memory,
      environment,
      available_tools: availableTools,
    };

    return renderPrompt(template, context);
  }

  /** ツールを登録する */
  addTool(tool: AgentTool): void {
    this.tools.push(tool);
  }

  /** 登録済みツール一覧を返す */
  getTools(): AgentTool[] {
    return [...this.tools];
  }
}
