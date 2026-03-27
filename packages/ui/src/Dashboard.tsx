import type { RuntimeSnapshot, TaskMarkdown } from "@symphony/shared";
import { Card } from "./Card.js";

export interface DashboardProps {
  snapshot: RuntimeSnapshot | null;
  tasks: TaskMarkdown[];
}

export function Dashboard({ snapshot, tasks }: DashboardProps) {
  if (!snapshot) {
    return (
      <div className="flex items-center justify-center py-16">
        <p className="text-sm text-[#9CA3AF]">接続中...</p>
      </div>
    );
  }

  const runningCount = Object.keys(snapshot.running).length;
  const doneCount = tasks.filter((t) => t.state === "done").length;
  const needsAttention = snapshot.awaitingDecision.length;

  return (
    <div className="space-y-4">
      <div className="animate-[fade-in_200ms_ease-out]">
        {needsAttention > 0 ? (
          <p className="text-base font-semibold text-[#374151]">
            要対応 {needsAttention}件
          </p>
        ) : (
          <p className="text-base font-semibold text-[#374151]">問題なし</p>
        )}
      </div>

      <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
        <Card className="p-4">
          <p className="text-xs text-[#9CA3AF]">実行中</p>
          <p className="mt-1 text-2xl font-semibold text-[#93B5E1]">
            {runningCount}
          </p>
        </Card>
        <Card className="p-4">
          <p className="text-xs text-[#9CA3AF]">完了</p>
          <p className="mt-1 text-2xl font-semibold text-[#A8D5BA]">
            {doneCount}
          </p>
        </Card>
        <Card className="p-4">
          <p className="text-xs text-[#9CA3AF]">判断待ち</p>
          <p className="mt-1 text-2xl font-semibold text-[#FFD6A5]">
            {needsAttention}
          </p>
        </Card>
      </div>

      {runningCount > 0 && (
        <div className="space-y-2">
          <p className="text-xs font-medium text-[#9CA3AF]">実行中タスク</p>
          {Object.values(snapshot.running).map((entry) => (
            <Card key={entry.task.id} className="p-3">
              <p className="truncate text-sm text-[#374151]">
                {entry.task.source_line}
              </p>
              <p className="mt-1 text-xs text-[#9CA3AF]">
                {entry.task.repo} / {entry.task.branch}
              </p>
            </Card>
          ))}
        </div>
      )}
    </div>
  );
}
