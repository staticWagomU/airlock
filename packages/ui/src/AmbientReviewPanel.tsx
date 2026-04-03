import type { AmbientTask } from "@symphony/shared";
import { Card } from "./Card.js";

export interface AmbientReviewPanelProps {
  approvalQueue: AmbientTask[];
  ambiguousQueue: AmbientTask[];
}

function TaskSummary({ task }: { task: AmbientTask }) {
  return (
    <div className="rounded-xl border border-[#E5E7EB] bg-[#FAFBFC] px-3 py-2">
      <p className="text-sm font-medium text-[#374151]">
        {task.original.title ?? task.original.text}
      </p>
      <p className="mt-1 text-xs text-[#9CA3AF]">
        {task.enrichment.summary ?? task.original.text}
      </p>
    </div>
  );
}

export function AmbientReviewPanel({
  approvalQueue,
  ambiguousQueue,
}: AmbientReviewPanelProps) {
  return (
    <div className="grid gap-4 md:grid-cols-2">
      <Card className="p-4">
        <div className="space-y-3">
          <div>
            <h2 className="text-sm font-semibold text-[#374151]">
              Approval Queue
            </h2>
            <p className="mt-1 text-xs text-[#9CA3AF]">
              人間確認が必要な ambient task
            </p>
          </div>
          {approvalQueue.length === 0 ? (
            <p className="text-sm text-[#9CA3AF]">現在は空です</p>
          ) : (
            <div className="space-y-2">
              {approvalQueue.map((task) => (
                <TaskSummary key={task.id} task={task} />
              ))}
            </div>
          )}
        </div>
      </Card>

      <Card className="p-4">
        <div className="space-y-3">
          <div>
            <h2 className="text-sm font-semibold text-[#374151]">
              Ambiguous Queue
            </h2>
            <p className="mt-1 text-xs text-[#9CA3AF]">
              境界判断を保留した ambient task
            </p>
          </div>
          {ambiguousQueue.length === 0 ? (
            <p className="text-sm text-[#9CA3AF]">現在は空です</p>
          ) : (
            <div className="space-y-2">
              {ambiguousQueue.map((task) => (
                <TaskSummary key={task.id} task={task} />
              ))}
            </div>
          )}
        </div>
      </Card>
    </div>
  );
}

