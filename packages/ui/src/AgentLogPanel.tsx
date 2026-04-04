import { useEffect, useRef } from "react";
import { Card } from "./Card.js";

export interface AgentLogPanelProps {
  logs: Array<{
    taskId: string;
    sessionId: string;
    message: string;
    timestamp: string;
  }>;
  maxDisplay?: number;
}

function formatTime(iso: string): string {
  const d = new Date(iso);
  const h = String(d.getHours()).padStart(2, "0");
  const m = String(d.getMinutes()).padStart(2, "0");
  const s = String(d.getSeconds()).padStart(2, "0");
  return `${h}:${m}:${s}`;
}

export function AgentLogPanel({
  logs,
  maxDisplay = 100,
}: AgentLogPanelProps) {
  const scrollRef = useRef<HTMLDivElement>(null);

  const visibleLogs = logs.slice(-maxDisplay).reverse();

  useEffect(() => {
    if (scrollRef.current) {
      scrollRef.current.scrollTop = 0;
    }
  }, [logs.length]);

  return (
    <Card className="p-4">
      <div className="space-y-3">
        <div className="flex items-center gap-2">
          <span
            className={`inline-block h-2 w-2 rounded-full ${
              logs.length > 0 ? "bg-[#059669]" : "bg-[#D1D5DB]"
            }`}
          />
          <h2 className="text-sm font-semibold text-[#374151]">
            エージェントログ
          </h2>
          {logs.length > 0 && (
            <span className="text-xs text-[#9CA3AF]">
              {logs.length}件
            </span>
          )}
        </div>

        {visibleLogs.length === 0 ? (
          <p className="text-sm text-[#9CA3AF]">ログなし</p>
        ) : (
          <div
            ref={scrollRef}
            className="max-h-80 overflow-y-auto rounded-xl border border-[#E5E7EB] bg-[#F0F6FF]"
          >
            <div className="divide-y divide-[#E5E7EB]">
              {visibleLogs.map((entry, i) => (
                <div
                  key={`${entry.sessionId}-${entry.timestamp}-${i}`}
                  className="px-3 py-2"
                >
                  <div className="flex items-baseline gap-3 font-mono text-xs">
                    <span className="shrink-0 text-[#9CA3AF]">
                      {formatTime(entry.timestamp)}
                    </span>
                    <span className="shrink-0 text-[#93B5E1]">
                      {entry.taskId.slice(0, 8)}
                    </span>
                    <span className="text-[#374151]">{entry.message}</span>
                  </div>
                </div>
              ))}
            </div>
          </div>
        )}
      </div>
    </Card>
  );
}
