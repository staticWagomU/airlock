import type { AgentTool, MCPServerConfig } from "@symphony/shared";

export interface MCPConnection {
  name: string;
  config: MCPServerConfig;
  tools: AgentTool[];
  connected: boolean;
}

export interface MCPTransport {
  /** MCP サーバーに接続してツール一覧を取得 */
  connect(config: MCPServerConfig): Promise<AgentTool[]>;
  /** ツールを実行 (60秒タイムアウト) */
  callTool(
    serverName: string,
    toolName: string,
    args: Record<string, unknown>,
  ): Promise<string>;
  /** 接続を切断 */
  disconnect(serverName: string): Promise<void>;
}

export class MockMCPTransport implements MCPTransport {
  private toolsByServer: Map<string, AgentTool[]>;

  constructor(toolsByServer?: Record<string, AgentTool[]>) {
    this.toolsByServer = new Map(Object.entries(toolsByServer ?? {}));
  }

  async connect(config: MCPServerConfig): Promise<AgentTool[]> {
    const tools = this.toolsByServer.get(config.name);
    if (!tools) {
      throw new Error(`No tools configured for server: ${config.name}`);
    }
    return tools;
  }

  async callTool(
    _serverName: string,
    toolName: string,
    args: Record<string, unknown>,
  ): Promise<string> {
    return `mock-result: ${toolName}(${JSON.stringify(args)})`;
  }

  async disconnect(_serverName: string): Promise<void> {
    // no-op
  }
}

export class MCPManager {
  private connections: Map<string, MCPConnection> = new Map();
  private transport: MCPTransport;
  private isShutdown = false;

  constructor(transport?: MCPTransport) {
    this.transport = transport ?? new MockMCPTransport();
  }

  /**
   * MCP サーバーを起動し、ツールを動的に発見・登録する。
   * 各サーバーの tools/list で利用可能ツールを取得。
   * 一部サーバーが接続失敗しても他は成功する（部分初期化）。
   */
  async initialize(configs: MCPServerConfig[]): Promise<void> {
    await Promise.allSettled(
      configs.map(async (config) => {
        try {
          const tools = await this.transport.connect(config);
          this.connections.set(config.name, {
            name: config.name,
            config,
            tools,
            connected: true,
          });
        } catch {
          this.connections.set(config.name, {
            name: config.name,
            config,
            tools: [],
            connected: false,
          });
        }
      }),
    );
  }

  /**
   * 登録済みの全 MCP ツールを AgentTool 形式で返す。
   * ツール名は "{serverName}.{toolName}" 形式でプレフィックスされる。
   */
  getTools(): AgentTool[] {
    const allTools: AgentTool[] = [];
    for (const conn of this.connections.values()) {
      if (!conn.connected) continue;
      for (const tool of conn.tools) {
        allTools.push({
          ...tool,
          name: `${conn.name}.${tool.name}`,
        });
      }
    }
    return allTools;
  }

  /**
   * MCP ツールを実行する (60秒タイムアウト, Yagi 準拠)。
   * ツール名が "{serverName}.{toolName}" 形式でない場合はエラー。
   */
  async callTool(
    qualifiedName: string,
    args: Record<string, unknown>,
  ): Promise<string> {
    if (this.isShutdown) {
      throw new Error("MCPManager has been shut down");
    }

    const dotIndex = qualifiedName.indexOf(".");
    if (dotIndex === -1) {
      throw new Error(
        `Invalid tool name format: "${qualifiedName}". Expected "serverName.toolName"`,
      );
    }

    const serverName = qualifiedName.slice(0, dotIndex);
    const toolName = qualifiedName.slice(dotIndex + 1);

    const conn = this.connections.get(serverName);
    if (!conn?.connected) {
      throw new Error(`Server not connected: ${serverName}`);
    }

    const toolExists = conn.tools.some((t) => t.name === toolName);
    if (!toolExists) {
      throw new Error(
        `Tool not found: "${toolName}" on server "${serverName}"`,
      );
    }

    return this.transport.callTool(serverName, toolName, args);
  }

  /**
   * 特定の MCP サーバーの接続状態を返す。
   */
  getConnection(name: string): MCPConnection | undefined {
    return this.connections.get(name);
  }

  /**
   * 全 MCP サーバーをシャットダウン。
   */
  async shutdown(): Promise<void> {
    this.isShutdown = true;
    const disconnects: Promise<void>[] = [];
    for (const conn of this.connections.values()) {
      if (conn.connected) {
        disconnects.push(
          this.transport.disconnect(conn.name).then(() => {
            conn.connected = false;
          }),
        );
      }
    }
    await Promise.all(disconnects);
  }
}
