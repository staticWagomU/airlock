import type { ExecutorResult, TaskPacket } from "@symphony/shared";
import { Card } from "./Card.js";

export interface ExecutorQueuePanelProps {
  packets: TaskPacket[];
  results: ExecutorResult[];
}

export function ExecutorQueuePanel({
  packets,
  results,
}: ExecutorQueuePanelProps) {
  return (
    <div className="grid gap-4 md:grid-cols-2">
      <Card className="p-4">
        <div className="space-y-3">
          <div>
            <h2 className="text-sm font-semibold text-[#374151]">
              Queued Packets
            </h2>
            <p className="mt-1 text-xs text-[#9CA3AF]">
              executor に投入済みの task packet
            </p>
          </div>
          {packets.length === 0 ? (
            <p className="text-sm text-[#9CA3AF]">キューは空です</p>
          ) : (
            <div className="space-y-2">
              {packets.map((packet) => (
                <div
                  key={packet.packetId}
                  className="rounded-xl border border-[#E5E7EB] bg-[#FAFBFC] px-3 py-2"
                >
                  <p className="text-sm font-medium text-[#374151]">
                    {packet.objective.title}
                  </p>
                  <p className="mt-1 text-xs text-[#9CA3AF]">
                    {packet.executionTarget} / {packet.boundary} /{" "}
                    {packet.packetId}
                  </p>
                </div>
              ))}
            </div>
          )}
        </div>
      </Card>

      <Card className="p-4">
        <div className="space-y-3">
          <div>
            <h2 className="text-sm font-semibold text-[#374151]">
              Executor Results
            </h2>
            <p className="mt-1 text-xs text-[#9CA3AF]">実行結果の履歴</p>
          </div>
          {results.length === 0 ? (
            <p className="text-sm text-[#9CA3AF]">結果はまだありません</p>
          ) : (
            <div className="space-y-2">
              {results.map((result) => (
                <div
                  key={result.packetId}
                  className="rounded-xl border border-[#E5E7EB] bg-[#FAFBFC] px-3 py-2"
                >
                  <p className="text-sm font-medium text-[#374151]">
                    {result.summary}
                  </p>
                  <p className="mt-1 text-xs text-[#9CA3AF]">
                    {result.status} / {result.executionTarget} /{" "}
                    {result.packetId}
                  </p>
                </div>
              ))}
            </div>
          )}
        </div>
      </Card>
    </div>
  );
}

