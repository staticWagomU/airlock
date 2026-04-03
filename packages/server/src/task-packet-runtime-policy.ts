import type { TaskPacket } from "@symphony/shared";

export type RuntimeAgentRunner = "mock" | "claude-code" | "codex";

export function validateTaskPacketAgainstRuntime(args: {
  packet: TaskPacket;
  agentRunnerType?: RuntimeAgentRunner;
}): string[] {
  const runner = args.agentRunnerType ?? "mock";
  if (runner === "mock") return [];

  const requiredTool = runner === "codex" ? "codex" : "claude_code";
  if (!args.packet.tools.allow.includes(requiredTool)) {
    return [
      `Configured agent runner "${runner}" requires "${requiredTool}" in tools.allow`,
    ];
  }

  return [];
}

export function selectTaskAgentFromPacket(packet: TaskPacket): string {
  if (packet.tools.allow.includes("codex") && !packet.tools.allow.includes("claude_code")) {
    return "codex";
  }
  if (
    packet.tools.allow.includes("claude_code") &&
    !packet.tools.allow.includes("codex")
  ) {
    return "claude-code";
  }
  return "";
}
