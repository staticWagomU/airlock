import { useRef, useEffect } from "react";
import { Card } from "./Card.js";
import { BoundaryBadge } from "./BoundaryBadge.js";

const ACTION_LABELS: Record<string, string> = {
  approve: "承認",
  reject: "却下",
  hold: "保留",
  dispatch: "実行",
  complete: "完了",
  cancel: "キャンセル",
  reassign: "再割当",
  escalate: "エスカレーション",
};

const ACTION_COLORS: Record<string, string> = {
  approve: "text-[#059669]",
  reject: "text-[#DC2626]",
  hold: "text-[#D97706]",
  dispatch: "text-[#2563EB]",
  complete: "text-[#059669]",
  cancel: "text-[#6B7280]",
  reassign: "text-[#7C3AED]",
  escalate: "text-[#DC2626]",
};

export interface AuditLogEntry {
  id: string;
  taskId: string;
  action: string;
  boundary?: "work" | "private" | "ambiguous";
  packetId?: string;
  executionProfileRef?: string;
  details?: Record<string, unknown>;
  timestamp: string;
}

export interface AuditLogPanelProps {
  entries: AuditLogEntry[];
  maxDisplay?: number;
}

function formatTime(iso: string): string {
  const d = new Date(iso);
  const h = String(d.getHours()).padStart(2, "0");
  const m = String(d.getMinutes()).padStart(2, "0");
  const s = String(d.getSeconds()).padStart(2, "0");
  return `${h}:${m}:${s}`;
}

export function AuditLogPanel({
  entries,
  maxDisplay = 50,
}: AuditLogPanelProps) {
  const scrollRef = useRef<HTMLDivElement>(null);

  const visibleEntries = entries.slice(-maxDisplay).reverse();

  useEffect(() => {
    if (scrollRef.current) {
      scrollRef.current.scrollTop = 0;
    }
  }, [entries.length]);

  return (
    <Card className="p-4">
      <div className="space-y-3">
        <div className="flex items-center gap-2">
          <span
            className={`inline-block h-2 w-2 rounded-full ${
              entries.length > 0 ? "bg-[#93B5E1]" : "bg-[#D1D5DB]"
            }`}
          />
          <h2 className="text-sm font-semibold text-[#374151]">
            実行監査ログ
          </h2>
          {entries.length > 0 && (
            <span className="text-xs text-[#9CA3AF]">
              {entries.length}件
            </span>
          )}
        </div>

        {visibleEntries.length === 0 ? (
          <p className="text-sm text-[#9CA3AF]">監査ログなし</p>
        ) : (
          <div
            ref={scrollRef}
            className="max-h-80 overflow-y-auto rounded-xl border border-[#E5E7EB] bg-[#F0F6FF]"
          >
            <table className="w-full text-xs">
              <thead>
                <tr className="border-b border-[#E5E7EB] text-left text-[#9CA3AF]">
                  <th className="px-3 py-2 font-medium">時刻</th>
                  <th className="px-3 py-2 font-medium">アクション</th>
                  <th className="px-3 py-2 font-medium">タスクID</th>
                  <th className="px-3 py-2 font-medium">境界</th>
                  <th className="px-3 py-2 font-medium">パケットID</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#E5E7EB]">
                {visibleEntries.map((entry) => (
                  <tr key={entry.id} className="hover:bg-[#E8F0FE]">
                    <td className="whitespace-nowrap px-3 py-2 font-mono text-[#9CA3AF]">
                      {formatTime(entry.timestamp)}
                    </td>
                    <td className="px-3 py-2">
                      <span
                        className={`font-medium ${ACTION_COLORS[entry.action] ?? "text-[#374151]"}`}
                      >
                        {ACTION_LABELS[entry.action] ?? entry.action}
                      </span>
                    </td>
                    <td className="px-3 py-2 font-mono text-[#374151]">
                      {entry.taskId.slice(0, 8)}
                    </td>
                    <td className="px-3 py-2">
                      {entry.boundary ? (
                        <BoundaryBadge
                          boundary={entry.boundary}
                          showJapanese
                          size="sm"
                        />
                      ) : (
                        <span className="text-[#D1D5DB]">-</span>
                      )}
                    </td>
                    <td className="px-3 py-2 font-mono text-[#9CA3AF]">
                      {entry.packetId
                        ? entry.packetId.slice(0, 8)
                        : "-"}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </Card>
  );
}
