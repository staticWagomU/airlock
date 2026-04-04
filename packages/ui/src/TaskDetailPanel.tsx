import { EnrichmentPanel, type EnrichmentPanelProps } from "./EnrichmentPanel.js";
import { EvidenceList, type EvidenceListProps } from "./EvidenceList.js";

export interface TaskDetailPanelProps {
  task: {
    id: string;
    boundary: "work" | "private" | "ambiguous";
    original: { text: string; title?: string };
    enrichment?: EnrichmentPanelProps["enrichment"];
    evidence: EvidenceListProps["evidence"];
    state?: { kind: string };
  } | null;
  onClose?: () => void;
  onReassign?: (taskId: string, mode: "ai" | "human") => void;
}

const BOUNDARY_STYLES: Record<
  string,
  { label: string; bg: string; text: string }
> = {
  work: { label: "Work", bg: "#E0EDFB", text: "#3B82F6" },
  private: { label: "Private", bg: "#D1FAE5", text: "#059669" },
  ambiguous: { label: "Ambiguous", bg: "#FFD6A5", text: "#92400E" },
};

function BoundaryBadge({ boundary }: { boundary: string }) {
  const style = BOUNDARY_STYLES[boundary] ?? {
    label: boundary,
    bg: "#F3F4F6",
    text: "#6B7280",
  };
  return (
    <span
      className="inline-block rounded-full px-2.5 py-0.5 text-xs font-medium"
      style={{ backgroundColor: style.bg, color: style.text }}
    >
      {style.label}
    </span>
  );
}

export function TaskDetailPanel({ task, onClose, onReassign }: TaskDetailPanelProps) {
  if (!task) {
    return (
      <div className="flex items-center justify-center py-16">
        <p className="text-sm text-[#9CA3AF]">タスクを選択してください</p>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0 flex-1">
          <div className="flex items-center gap-2">
            <h2 className="text-base font-semibold text-[#374151] truncate">
              {task.original.title ?? task.original.text}
            </h2>
            <BoundaryBadge boundary={task.boundary} />
            {task.state && (
              <span className="text-xs text-[#9CA3AF]">
                {task.state.kind}
              </span>
            )}
          </div>
          {onReassign && (
            <div className="mt-2 flex items-center gap-1.5">
              <span className="text-xs text-[#9CA3AF] mr-1">実行モード</span>
              <button
                type="button"
                className="rounded-full px-3 py-1 text-xs font-medium border border-[#93B5E1] text-[#93B5E1] bg-transparent transition-colors hover:bg-[#E0EDFB] cursor-pointer"
                onClick={() => onReassign(task.id, "ai")}
              >
                AI 実行
              </button>
              <button
                type="button"
                className="rounded-full px-3 py-1 text-xs font-medium border border-[#F2918C] text-[#F2918C] bg-transparent transition-colors hover:bg-[#FFF0EF] cursor-pointer"
                onClick={() => onReassign(task.id, "human")}
              >
                手動実行
              </button>
            </div>
          )}
        </div>
        {onClose && (
          <button
            type="button"
            className="shrink-0 rounded-lg border border-[#D1D5DB] bg-transparent px-2.5 py-1 text-xs text-[#374151] transition-colors hover:bg-[#F0F6FF] cursor-pointer"
            onClick={onClose}
          >
            &#10005;
          </button>
        )}
      </div>

      {/* Original text */}
      <div>
        <p className="text-xs font-medium text-[#9CA3AF] tracking-wide">
          オリジナル
        </p>
        <p className="mt-1 text-sm text-[#374151] whitespace-pre-wrap leading-relaxed">
          {task.original.text}
        </p>
      </div>

      {/* Divider */}
      <hr className="border-[#F0F0F0]" />

      {/* Enrichment */}
      <EnrichmentPanel enrichment={task.enrichment} />

      {/* Divider */}
      <hr className="border-[#F0F0F0]" />

      {/* Evidence */}
      <EvidenceList evidence={task.evidence} />
    </div>
  );
}
