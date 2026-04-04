import type { AmbientTask } from "@symphony/shared";
import { BoundaryBadge } from "./BoundaryBadge.js";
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
  const confidence = task.classification?.boundaryConfidence;

  return (
    <div className="rounded-xl border border-[#E5E7EB] bg-[#FAFBFC] px-3 py-2">
      <div className="flex items-start justify-between gap-2">
        <p className="text-sm font-medium text-[#374151]">
          {task.original.title ?? task.original.text}
        </p>
        <BoundaryBadge
          boundary={task.boundary}
          confidence={confidence}
        />
      </div>
      <p className="mt-1 text-xs text-[#9CA3AF]">
        {task.enrichment.summary ?? task.original.text}
      </p>
      {task.classification && (
        <p className="mt-1 text-[10px] text-[#9CA3AF]">
          分類: {task.classification.boundary} ({task.classification.boundaryConfidence}) / 実行: {task.classification.executionMode} ({task.classification.modeConfidence})
        </p>
      )}
      <div className="mt-3 flex flex-wrap gap-2">
        {task.boundary === "ambiguous" ? (
          <>
            <button
              type="button"
              onClick={() => onApproveTask?.(task.id, "work")}
              className="rounded-full px-3 py-1 text-xs font-medium cursor-pointer transition-colors hover:opacity-80"
              style={{
                backgroundColor: "#EBF0F7",
                borderWidth: "1.5px",
                borderStyle: "solid",
                borderColor: "#93B5E1",
                color: "#4A6FA5",
              }}
            >
              仕事 Work
            </button>
            <button
              type="button"
              onClick={() => onApproveTask?.(task.id, "private")}
              className="rounded-full px-3 py-1 text-xs font-medium cursor-pointer transition-colors hover:opacity-80"
              style={{
                backgroundColor: "#FEF0EF",
                borderWidth: "1.5px",
                borderStyle: "solid",
                borderColor: "#F2918C",
                color: "#C4635E",
              }}
            >
              私用 Private
            </button>
          </>
        ) : (
          <button
            type="button"
            onClick={() => onApproveTask?.(task.id)}
            className="rounded-full bg-[#F0F6FF] px-2 py-1 text-xs text-[#374151] cursor-pointer"
          >
            Approve
          </button>
        )}
        <button
          type="button"
          onClick={() => onHoldTask?.(task.id)}
          className="rounded-full bg-[#F5F5F5] px-2 py-1 text-xs text-[#6B7280] cursor-pointer"
        >
          Hold
        </button>
        <button
          type="button"
          onClick={() => onRejectTask?.(task.id)}
          className="rounded-full bg-[#FEE2E2] px-2 py-1 text-xs text-[#991B1B] cursor-pointer"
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
