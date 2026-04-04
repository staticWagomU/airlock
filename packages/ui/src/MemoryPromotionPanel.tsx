import type { PromotionCandidate } from "@symphony/shared";
import { Card } from "./Card.js";

export interface MemoryPromotionPanelProps {
  candidates: PromotionCandidate[];
  onApprove: (candidateId: string) => void;
  onReject: (candidateId: string) => void;
}

const BOUNDARY_LABELS: Record<PromotionCandidate["boundary"], string> = {
  work: "仕事",
  private: "私用",
};

const BOUNDARY_COLORS: Record<
  PromotionCandidate["boundary"],
  { text: string; bg: string }
> = {
  work: { text: "#93B5E1", bg: "#F0F6FF" },
  private: { text: "#F2918C", bg: "#FFF5F4" },
};

const KIND_LABELS: Record<PromotionCandidate["suggestedKind"], string> = {
  person_role_fact: "人物・役割",
  meeting_fact: "会議",
  project_fact: "プロジェクト",
  preference_fact: "好み",
  rule_fact: "ルール",
};

function confidenceColor(confidence: number): string {
  if (confidence >= 0.8) return "#A8D5BA";
  if (confidence >= 0.5) return "#FFD6A5";
  return "#F4A4A4";
}

function formatDate(ts: string): string {
  return new Date(ts).toLocaleString("ja-JP", {
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
  });
}

export function MemoryPromotionPanel({
  candidates,
  onApprove,
  onReject,
}: MemoryPromotionPanelProps) {
  const pendingCandidates = candidates.filter((c) => c.status === "pending");

  return (
    <div className="space-y-4">
      {/* Header */}
      <div className="flex items-center gap-2">
        <h2 className="text-base font-medium text-[#374151]">
          メモリ昇格候補
        </h2>
        {pendingCandidates.length > 0 && (
          <span
            className="inline-flex items-center justify-center rounded-full px-2 py-0.5 text-xs font-medium"
            style={{ backgroundColor: "#F0F6FF", color: "#93B5E1" }}
          >
            {pendingCandidates.length}
          </span>
        )}
      </div>

      {/* Empty state */}
      {pendingCandidates.length === 0 ? (
        <div className="flex flex-col items-center justify-center py-12">
          <svg
            className="mb-2"
            width="24"
            height="24"
            viewBox="0 0 24 24"
            fill="none"
            stroke="#9CA3AF"
            strokeWidth="2"
            strokeLinecap="round"
            strokeLinejoin="round"
          >
            <path d="M20 6L9 17l-5-5" />
          </svg>
          <p className="text-sm text-[#9CA3AF]">昇格候補はありません</p>
        </div>
      ) : (
        <div className="space-y-3">
          {pendingCandidates.map((candidate) => {
            const bColor = BOUNDARY_COLORS[candidate.boundary];
            const confColor = confidenceColor(candidate.confidence);
            const confPercent = Math.round(candidate.confidence * 100);

            return (
              <Card key={candidate.id} className="p-4">
                {/* Top row: boundary badge + kind label */}
                <div className="flex items-center justify-between mb-2">
                  <span
                    className="rounded-full px-2 py-0.5 text-xs font-medium"
                    style={{
                      color: bColor.text,
                      backgroundColor: bColor.bg,
                    }}
                  >
                    {BOUNDARY_LABELS[candidate.boundary]}
                  </span>
                  <span className="text-xs text-[#9CA3AF]">
                    {KIND_LABELS[candidate.suggestedKind]}
                  </span>
                </div>

                {/* Suggested fact */}
                <p className="text-sm text-[#374151] leading-relaxed mb-3">
                  {candidate.suggestedFact}
                </p>

                {/* Confidence + date row */}
                <div className="flex items-center justify-between mb-3">
                  <span className="text-xs text-[#9CA3AF]">
                    {formatDate(candidate.createdAt)}
                  </span>
                  <div className="flex items-center gap-2">
                    <div
                      className="h-1.5 w-16 rounded-full overflow-hidden"
                      style={{ backgroundColor: "#E5E7EB" }}
                    >
                      <div
                        className="h-full rounded-full transition-all duration-300"
                        style={{
                          width: `${confPercent}%`,
                          backgroundColor: confColor,
                        }}
                      />
                    </div>
                    <span
                      className="text-xs font-medium"
                      style={{ color: confColor }}
                    >
                      {confPercent}%
                    </span>
                  </div>
                </div>

                {/* Action buttons */}
                <div className="flex items-center justify-end gap-2">
                  <button
                    type="button"
                    className="rounded-full border px-3 py-1 text-xs font-medium transition-colors cursor-pointer"
                    style={{
                      borderColor: "#F4A4A4",
                      color: "#F4A4A4",
                      backgroundColor: "transparent",
                    }}
                    onMouseEnter={(e) => {
                      e.currentTarget.style.backgroundColor = "#FFF5F4";
                    }}
                    onMouseLeave={(e) => {
                      e.currentTarget.style.backgroundColor = "transparent";
                    }}
                    onClick={() => onReject(candidate.id)}
                  >
                    却下
                  </button>
                  <button
                    type="button"
                    className="rounded-full border px-3 py-1 text-xs font-medium transition-colors cursor-pointer"
                    style={{
                      borderColor: "#A8D5BA",
                      color: "#6B9E7D",
                      backgroundColor: "transparent",
                    }}
                    onMouseEnter={(e) => {
                      e.currentTarget.style.backgroundColor = "#F0FAF4";
                    }}
                    onMouseLeave={(e) => {
                      e.currentTarget.style.backgroundColor = "transparent";
                    }}
                    onClick={() => onApprove(candidate.id)}
                  >
                    承認
                  </button>
                </div>
              </Card>
            );
          })}
        </div>
      )}
    </div>
  );
}
