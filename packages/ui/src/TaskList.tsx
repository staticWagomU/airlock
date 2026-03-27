import type { TaskMarkdown, TaskState } from "@symphony/shared";
import { useState } from "react";
import { TaskCard } from "./TaskCard.js";

export interface TaskListProps {
  tasks: TaskMarkdown[];
  onTaskClick?: (task: TaskMarkdown) => void;
}

const FILTER_OPTIONS: { label: string; value: TaskState | "all" }[] = [
  { label: "すべて", value: "all" },
  { label: "実行中", value: "running" },
  { label: "判断待ち", value: "awaiting_decision" },
  { label: "完了", value: "done" },
  { label: "中止", value: "cancelled" },
];

export function TaskList({ tasks, onTaskClick }: TaskListProps) {
  const [filter, setFilter] = useState<TaskState | "all">("all");

  const filtered =
    filter === "all" ? tasks : tasks.filter((t) => t.state === filter);

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap gap-2">
        {FILTER_OPTIONS.map((opt) => (
          <button
            key={opt.value}
            type="button"
            className={`rounded-full border px-3 py-1 text-xs transition-colors cursor-pointer ${
              filter === opt.value
                ? "border-[#93B5E1] bg-[#F0F6FF] text-[#374151]"
                : "border-[#E5E7EB] bg-transparent text-[#9CA3AF] hover:bg-[#F0F6FF]"
            }`}
            onClick={() => setFilter(opt.value)}
          >
            {opt.label}
          </button>
        ))}
      </div>

      {filtered.length === 0 ? (
        <div className="flex items-center justify-center py-12">
          <p className="text-sm text-[#9CA3AF]">タスクなし</p>
        </div>
      ) : (
        <div className="space-y-2">
          {filtered.map((task) => (
            <div key={task.id} className="animate-[fade-in_200ms_ease-out]">
              <TaskCard task={task} onClick={onTaskClick} />
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
