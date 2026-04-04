export interface EscalationBannerProps {
  escalations: Array<{
    taskId: string;
    reason: string;
    severity: "info" | "warning" | "critical";
    timestamp: string;
  }>;
  onDismiss?: () => void;
}

const severityStyles: Record<
  "info" | "warning" | "critical",
  { bg: string; border: string; dot: string }
> = {
  info: {
    bg: "bg-[#EBF2FA]",
    border: "border-[#93B5E1]",
    dot: "bg-[#93B5E1]",
  },
  warning: {
    bg: "bg-[#FFF8EF]",
    border: "border-[#FFD6A5]",
    dot: "bg-[#FFD6A5]",
  },
  critical: {
    bg: "bg-[#FFF0EF]",
    border: "border-[#F2918C]",
    dot: "bg-[#F2918C]",
  },
};

function highestSeverity(
  escalations: Array<{ severity: "info" | "warning" | "critical" }>,
): "info" | "warning" | "critical" {
  const rank = { info: 0, warning: 1, critical: 2 } as const;
  let max: "info" | "warning" | "critical" = "info";
  for (const e of escalations) {
    if (rank[e.severity] > rank[max]) {
      max = e.severity;
    }
  }
  return max;
}

export function EscalationBanner({
  escalations,
  onDismiss,
}: EscalationBannerProps) {
  if (escalations.length === 0) return null;

  const severity = highestSeverity(escalations);
  const styles = severityStyles[severity];
  const latest = escalations[escalations.length - 1];

  return (
    <div
      className={`rounded-2xl border ${styles.border} ${styles.bg} px-4 py-3`}
    >
      <div className="flex items-center justify-between gap-3">
        <div className="flex items-center gap-3 min-w-0">
          <span
            className={`inline-block h-2.5 w-2.5 shrink-0 rounded-full ${styles.dot}`}
          />
          <div className="min-w-0">
            <span className="text-sm font-semibold text-[#374151]">
              エスカレーション
            </span>
            <span className="ml-2 text-xs text-[#9CA3AF]">
              {escalations.length}件
            </span>
            <p className="mt-0.5 truncate text-sm text-[#374151]">
              <span className="font-mono text-xs text-[#93B5E1]">
                {latest.taskId.slice(0, 8)}
              </span>
              <span className="mx-1.5 text-[#D1D5DB]">|</span>
              {latest.reason}
            </p>
          </div>
        </div>
        {onDismiss && (
          <button
            type="button"
            onClick={onDismiss}
            className="shrink-0 rounded-full border border-[#D1D5DB] bg-transparent px-3 py-1 text-xs font-medium text-[#374151] transition-colors duration-200 hover:bg-[#F0F6FF] focus:outline-none focus:ring-2 focus:ring-[#93B5E1] focus:ring-offset-2 cursor-pointer"
          >
            クリア
          </button>
        )}
      </div>
    </div>
  );
}
