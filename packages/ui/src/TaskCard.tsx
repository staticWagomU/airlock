import type { TaskMarkdown, TaskState } from "@symphony/shared";
import { Card } from "./Card.js";

export interface TaskCardProps {
  task: TaskMarkdown;
  onClick?: (task: TaskMarkdown) => void;
}

const stateColors: Record<TaskState, string> = {
  pending_triage: "text-[#9CA3AF]",
  awaiting_decision: "text-[#FFD6A5]",
  unclaimed: "text-[#9CA3AF]",
  claimed: "text-[#93B5E1]",
  running: "text-[#93B5E1]",
  retry_queued: "text-[#FFD6A5]",
  review: "text-[#FFD6A5]",
  done: "text-[#A8D5BA]",
  cancelled: "text-[#F4A4A4]",
};

const stateLabels: Record<TaskState, string> = {
  pending_triage: "Triage待ち",
  awaiting_decision: "判断待ち",
  unclaimed: "未着手",
  claimed: "割当済",
  running: "実行中",
  retry_queued: "リトライ待ち",
  review: "レビュー",
  done: "完了",
  cancelled: "中止",
};

export function TaskCard({ task, onClick }: TaskCardProps) {
  return (
    <Card className="p-4" onClick={onClick ? () => onClick(task) : undefined}>
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0 flex-1">
          <p className="truncate text-sm font-medium text-[#374151]">
            {task.source_line}
          </p>
          <p className="mt-1 text-xs text-[#9CA3AF]">
            {task.repo} / {task.branch}
          </p>
        </div>
        <span
          className={`shrink-0 text-xs font-medium ${stateColors[task.state]}`}
        >
          {stateLabels[task.state]}
        </span>
      </div>
      <div className="mt-2 flex items-center gap-2 text-xs text-[#9CA3AF]">
        <span>{task.mode === "ai" ? "AI" : "手動"}</span>
        <span aria-hidden="true">·</span>
        <span>{task.agent}</span>
      </div>
    </Card>
  );
}
