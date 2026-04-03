import type { AmbientTask } from "@symphony/shared";
import { Card } from "./Card.js";

export interface AmbientReviewPanelProps {
  approvalQueue: AmbientTask[];
  ambiguousQueue: AmbientTask[];
  onApproveTask?: (taskId: string, boundary?: "work" | "private") => void;
  onRejectTask?: (taskId: string) => void;
  onHoldTask?: (taskId: string) => void;
}

function TaskSummary({
  task,
  onApproveTask,
  onRejectTask,
  onHoldTask,
}: {
  task: AmbientTask;
  onApproveTask?: (taskId: string, boundary?: "work" | "private") => void;
  onRejectTask?: (taskId: string) => void;
  onHoldTask?: (taskId: string) => void;
}) {
  return (
    <div className="rounded-xl border border-[#E5E7EB] bg-[#FAFBFC] px-3 py-2">
      <p className="text-sm font-medium text-[#374151]">
        {task.original.title ?? task.original.text}
      </p>
      <p className="mt-1 text-xs text-[#9CA3AF]">
        {task.enrichment.summary ?? task.original.text}
      </p>
      <div className="mt-3 flex flex-wrap gap-2">
        {task.boundary === "ambiguous" ? (
          <>
            <button
              type="button"
              onClick={() => onApproveTask?.(task.id, "work")}
              className="rounded-full bg-[#F0F6FF] px-2 py-1 text-xs text-[#374151]"
            >
              Approve Work
            </button>
            <button
              type="button"
              onClick={() => onApproveTask?.(task.id, "private")}
              className="rounded-full bg-[#F0F6FF] px-2 py-1 text-xs text-[#374151]"
            >
              Approve Private
            </button>
          </>
        ) : (
          <button
            type="button"
            onClick={() => onApproveTask?.(task.id)}
            className="rounded-full bg-[#F0F6FF] px-2 py-1 text-xs text-[#374151]"
          >
            Approve
          </button>
        )}
        <button
          type="button"
          onClick={() => onHoldTask?.(task.id)}
          className="rounded-full bg-[#F5F5F5] px-2 py-1 text-xs text-[#6B7280]"
        >
          Hold
        </button>
        <button
          type="button"
          onClick={() => onRejectTask?.(task.id)}
          className="rounded-full bg-[#FEE2E2] px-2 py-1 text-xs text-[#991B1B]"
        >
          Reject
        </button>
      </div>
    </div>
  );
}

export function AmbientReviewPanel({
  approvalQueue,
  ambiguousQueue,
  onApproveTask,
  onRejectTask,
  onHoldTask,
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
                <TaskSummary
                  key={task.id}
                  task={task}
                  onApproveTask={onApproveTask}
                  onRejectTask={onRejectTask}
                  onHoldTask={onHoldTask}
                />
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
                <TaskSummary
                  key={task.id}
                  task={task}
                  onApproveTask={onApproveTask}
                  onRejectTask={onRejectTask}
                  onHoldTask={onHoldTask}
                />
              ))}
            </div>
          )}
        </div>
      </Card>
    </div>
  );
}
