import type { AmbientTask, Boundary } from "@airlock/shared";
import { BoundaryBadge } from "./BoundaryBadge.js";
import { Card } from "./Card.js";

export interface AmbientTaskListProps {
  tasks: AmbientTask[];
  selectedBoundary: Boundary;
  onBoundaryChange: (boundary: Boundary) => void;
  onSelectTask?: (taskId: string) => void;
  selectedTaskId?: string;
}

const BOUNDARY_OPTIONS: {
  label: string;
  value: Boundary;
  activeBg: string;
  activeBorder: string;
  activeText: string;
}[] = [
  {
    label: "Work",
    value: "work",
    activeBg: "#EBF0F7",
    activeBorder: "#93B5E1",
    activeText: "#4A6FA5",
  },
  {
    label: "Private",
    value: "private",
    activeBg: "#FEF0EF",
    activeBorder: "#F2918C",
    activeText: "#C4635E",
  },
  {
    label: "Ambiguous",
    value: "ambiguous",
    activeBg: "#FFF8EE",
    activeBorder: "#FFD6A5",
    activeText: "#B8860B",
  },
];

const APPROVAL_LABELS: Record<AmbientTask["state"]["approvalStatus"], string> =
  {
    auto: "自動",
    needs_review: "確認待ち",
    forbidden: "禁止",
  };

export function AmbientTaskList({
  tasks,
  selectedBoundary,
  onBoundaryChange,
  onSelectTask,
  selectedTaskId,
}: AmbientTaskListProps) {
  const visibleCount = tasks.length;

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-sm font-semibold text-[#374151]">Tasks</h2>
          <p className="mt-1 text-xs text-[#9CA3AF]">
            {visibleCount}件 ·{" "}
            {selectedBoundary === "ambiguous" ? "確認待ち" : "実行候補"}
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          {BOUNDARY_OPTIONS.map((opt) => {
            const isActive = selectedBoundary === opt.value;
            return (
              <button
                key={opt.value}
                type="button"
                className={`rounded-full border px-3 py-1 text-xs font-medium transition-colors cursor-pointer ${
                  isActive
                    ? ""
                    : "border-[#E5E7EB] bg-transparent text-[#9CA3AF] hover:bg-[#F0F6FF]"
                }`}
                style={
                  isActive
                    ? {
                        backgroundColor: opt.activeBg,
                        borderColor: opt.activeBorder,
                        color: opt.activeText,
                      }
                    : undefined
                }
                onClick={() => onBoundaryChange(opt.value)}
              >
                {opt.label}
              </button>
            );
          })}
        </div>
      </div>

      {tasks.length === 0 ? (
        <div className="flex items-center justify-center py-12">
          <p className="text-sm text-[#9CA3AF]">
            ambient task はまだありません
          </p>
        </div>
      ) : (
        <div className="space-y-3">
          {tasks.map((task) => (
            <Card
              key={task.id}
              className={`p-4${onSelectTask ? " transition-colors hover:bg-[#F0F6FF]" : ""} ${
                selectedTaskId === task.id
                  ? "border-[#93B5E1] bg-[#F0F6FF]"
                  : ""
              }`}
              onClick={onSelectTask ? () => onSelectTask(task.id) : undefined}
            >
              <div className="flex items-start justify-between gap-3">
                <div className="min-w-0 flex-1">
                  <p className="truncate text-sm font-medium text-[#374151]">
                    {task.original.title ?? task.original.text}
                  </p>
                  <p className="mt-1 line-clamp-2 text-xs text-[#9CA3AF]">
                    {task.enrichment.summary ?? task.original.text}
                  </p>
                </div>
                <span className="shrink-0 text-xs font-medium text-[#93B5E1]">
                  {APPROVAL_LABELS[task.state.approvalStatus]}
                </span>
              </div>

              <div className="mt-3 flex flex-wrap items-center gap-2 text-xs text-[#9CA3AF]">
                <BoundaryBadge
                  boundary={task.boundary}
                  confidence={task.classification?.boundaryConfidence}
                />
                <span aria-hidden="true">·</span>
                <span>{task.state.kind}</span>
                <span aria-hidden="true">·</span>
                <span>{task.dispatch.preferredExecution}</span>
                <span aria-hidden="true">·</span>
                <span>
                  confidence {Math.round(task.enrichment.confidence * 100)}%
                </span>
              </div>

              {task.enrichment.nextActions.length > 0 ? (
                <div className="mt-3">
                  <p className="text-xs font-medium text-[#374151]">
                    Next Actions
                  </p>
                  <ul className="mt-1 space-y-1 text-xs text-[#9CA3AF]">
                    {task.enrichment.nextActions.slice(0, 3).map((action) => (
                      <li key={action}>• {action}</li>
                    ))}
                  </ul>
                </div>
              ) : null}
            </Card>
          ))}
        </div>
      )}
    </div>
  );
}
