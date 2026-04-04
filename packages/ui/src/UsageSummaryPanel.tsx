import type { ProviderUsageSnapshot, UsageSummary, UsageWindow } from "@symphony/shared";

export interface UsageSummaryPanelProps {
  usage: UsageSummary | null;
}

function formatTimestamp(epochMs: number): string {
  return new Date(epochMs).toLocaleString("ja-JP", {
    month: "short",
    day: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });
}

function formatResetTime(epochMs: number): string {
  return new Date(epochMs).toLocaleTimeString("ja-JP", {
    hour: "2-digit",
    minute: "2-digit",
  });
}

function WindowBar({ window }: { window: UsageWindow }) {
  const isWarning = window.usedPercent > 80;
  const barColor = isWarning ? "bg-[#F2918C]" : "bg-[#93B5E1]";

  return (
    <div className="space-y-1">
      <div className="flex items-center justify-between text-xs text-[#9CA3AF]">
        <span>{window.label}</span>
        {window.resetAt && (
          <span>リセット {formatResetTime(window.resetAt)}</span>
        )}
      </div>
      <div className="h-2 w-full rounded-full bg-[#E5E7EB]">
        <div
          className={`h-2 rounded-full transition-all ${barColor}`}
          style={{ width: `${Math.min(window.usedPercent, 100)}%` }}
        />
      </div>
      <p className="text-right text-xs text-[#9CA3AF]">
        {Math.round(window.usedPercent)}%
      </p>
    </div>
  );
}

function ProviderCard({ snapshot }: { snapshot: ProviderUsageSnapshot }) {
  return (
    <div className="rounded-2xl border border-[#E5E7EB] bg-white p-5 space-y-4">
      {/* Header */}
      <div className="flex items-center justify-between">
        <h3 className="text-sm font-semibold text-[#374151]">
          {snapshot.displayName}
        </h3>
        {snapshot.plan && (
          <span className="rounded-full bg-[#F0F6FF] px-2.5 py-0.5 text-xs font-medium text-[#374151]">
            {snapshot.plan}
          </span>
        )}
      </div>

      {/* Error */}
      {snapshot.error && (
        <div className="rounded-xl bg-[#FEF2F2] px-4 py-3">
          <p className="text-xs font-medium text-[#F2918C]">
            {snapshot.error}
          </p>
        </div>
      )}

      {/* Windows */}
      {snapshot.windows.length > 0 ? (
        <div className="space-y-3">
          {snapshot.windows.map((w, i) => (
            <WindowBar key={`${snapshot.provider}-window-${i}`} window={w} />
          ))}
        </div>
      ) : (
        !snapshot.error && (
          <p className="text-xs text-[#9CA3AF]">ウィンドウデータなし</p>
        )
      )}
    </div>
  );
}

export function UsageSummaryPanel({ usage }: UsageSummaryPanelProps) {
  if (!usage) {
    return (
      <div className="space-y-4">
        <h2 className="text-sm font-semibold text-[#374151]">LLM 使用量</h2>
        <div className="rounded-2xl border border-[#E5E7EB] bg-white p-6">
          <div className="flex items-center justify-center py-8">
            <p className="text-sm text-[#9CA3AF]">使用量データなし</p>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-4">
      {/* Header */}
      <div className="flex items-center justify-between">
        <h2 className="text-sm font-semibold text-[#374151]">LLM 使用量</h2>
        <p className="text-xs text-[#9CA3AF]">
          {formatTimestamp(usage.updatedAt)}
        </p>
      </div>

      {/* Provider cards */}
      {usage.providers.length === 0 ? (
        <div className="rounded-2xl border border-[#E5E7EB] bg-white p-6">
          <p className="text-sm text-[#9CA3AF] text-center">
            プロバイダデータなし
          </p>
        </div>
      ) : (
        <div className="space-y-3">
          {usage.providers.map((provider) => (
            <ProviderCard key={provider.provider} snapshot={provider} />
          ))}
        </div>
      )}
    </div>
  );
}
