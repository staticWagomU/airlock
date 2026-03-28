import type { SubAgentTask } from "@symphony/shared";
import { useState } from "react";
import { Card } from "./Card.js";

export interface SubAgentPanelProps {
  subAgents: SubAgentTask[];
}

function StatusBadge({ status }: { status: SubAgentTask["status"] }) {
  switch (status) {
    case "running":
      return (
        <span className="inline-flex items-center gap-1 rounded-full bg-[#E0EDFB] px-2 py-0.5 text-xs font-medium text-[#3B82F6]">
          <span className="inline-block h-2 w-2 animate-spin rounded-full border border-[#3B82F6] border-t-transparent" />
          実行中
        </span>
      );
    case "completed":
      return (
        <span className="inline-flex items-center gap-1 rounded-full bg-[#D1FAE5] px-2 py-0.5 text-xs font-medium text-[#059669]">
          <span>&#10003;</span>
          完了
        </span>
      );
    case "failed":
      return (
        <span className="inline-flex items-center gap-1 rounded-full bg-[#FEE2E2] px-2 py-0.5 text-xs font-medium text-[#DC2626]">
          <span>&#10005;</span>
          失敗
        </span>
      );
  }
}

function formatDuration(
  startedAt: string,
  completedAt?: string,
): string | null {
  if (!completedAt) return null;
  const ms = new Date(completedAt).getTime() - new Date(startedAt).getTime();
  if (ms < 1000) return `${ms}ms`;
  const sec = Math.floor(ms / 1000);
  if (sec < 60) return `${sec}s`;
  const min = Math.floor(sec / 60);
  const remainSec = sec % 60;
  return `${min}m ${remainSec}s`;
}

function SubAgentItem({ agent }: { agent: SubAgentTask }) {
  const [expanded, setExpanded] = useState(false);
  const duration = formatDuration(agent.startedAt, agent.completedAt);
  const truncatedPrompt =
    agent.prompt.length > 80 ? `${agent.prompt.slice(0, 80)}...` : agent.prompt;

  return (
    <Card className="p-4">
      <div className="flex items-start justify-between gap-2">
        <div className="min-w-0 flex-1">
          <div className="flex items-center gap-2">
            <span className="text-xs font-mono text-[#9CA3AF]">{agent.id}</span>
            <StatusBadge status={agent.status} />
            {duration && (
              <span className="text-xs text-[#9CA3AF]">{duration}</span>
            )}
          </div>
          <p className="mt-1 text-xs text-[#9CA3AF]">
            親タスク: {agent.parentTaskId}
          </p>
          <p className="mt-1 truncate text-sm text-[#374151]">
            {truncatedPrompt}
          </p>
        </div>
        {(agent.result || agent.error) && (
          <button
            type="button"
            className="shrink-0 rounded-lg border border-[#D1D5DB] bg-transparent px-2 py-1 text-xs text-[#374151] transition-colors hover:bg-[#F0F6FF] cursor-pointer"
            onClick={() => setExpanded(!expanded)}
          >
            {expanded ? "閉じる" : "詳細"}
          </button>
        )}
      </div>
      {expanded && agent.result && (
        <div className="mt-3 rounded-lg bg-[#F0F6FF] p-3">
          <p className="text-xs font-medium text-[#9CA3AF]">結果</p>
          <pre className="mt-1 whitespace-pre-wrap text-xs text-[#374151]">
            {agent.result}
          </pre>
        </div>
      )}
      {expanded && agent.error && (
        <div className="mt-3 rounded-lg bg-[#FEE2E2] p-3">
          <p className="text-xs font-medium text-[#DC2626]">エラー</p>
          <pre className="mt-1 whitespace-pre-wrap text-xs text-[#374151]">
            {agent.error}
          </pre>
        </div>
      )}
    </Card>
  );
}

export function SubAgentPanel({ subAgents }: SubAgentPanelProps) {
  if (subAgents.length === 0) {
    return (
      <div className="space-y-4">
        <h2 className="text-base font-semibold text-[#374151]">SubAgents</h2>
        <div className="flex items-center justify-center py-16">
          <p className="text-sm text-[#9CA3AF]">サブエージェントなし</p>
        </div>
      </div>
    );
  }

  const runningCount = subAgents.filter((a) => a.status === "running").length;
  const completedCount = subAgents.filter(
    (a) => a.status === "completed",
  ).length;
  const failedCount = subAgents.filter((a) => a.status === "failed").length;

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between">
        <h2 className="text-base font-semibold text-[#374151]">
          SubAgents
          <span className="ml-2 text-sm font-normal text-[#9CA3AF]">
            {subAgents.length}件
          </span>
        </h2>
        <div className="flex gap-2 text-xs text-[#9CA3AF]">
          {runningCount > 0 && (
            <span className="text-[#3B82F6]">{runningCount} 実行中</span>
          )}
          {completedCount > 0 && (
            <span className="text-[#059669]">{completedCount} 完了</span>
          )}
          {failedCount > 0 && (
            <span className="text-[#DC2626]">{failedCount} 失敗</span>
          )}
        </div>
      </div>
      <div className="space-y-3">
        {subAgents.map((agent) => (
          <SubAgentItem key={agent.id} agent={agent} />
        ))}
      </div>
    </div>
  );
}
