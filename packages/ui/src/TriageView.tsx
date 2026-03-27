import type { TriageResult } from "@symphony/shared";
import { TriageCard } from "./TriageCard.js";

export interface TriageViewProps {
  queue: TriageResult[];
  onApprove: (taskId: string) => void;
  onReject: (taskId: string) => void;
  onHold: (taskId: string) => void;
}

export function TriageView({
  queue,
  onApprove,
  onReject,
  onHold,
}: TriageViewProps) {
  if (queue.length === 0) {
    return (
      <div className="flex items-center justify-center py-16">
        <p className="text-sm text-[#9CA3AF]">全て対応済み</p>
      </div>
    );
  }

  return (
    <div className="space-y-3">
      <p className="text-xs font-medium text-[#9CA3AF]">
        トリアージキュー ({queue.length}件)
      </p>
      {queue.map((result) => (
        <div
          key={result.entry.description}
          className="animate-[fade-in_200ms_ease-out]"
        >
          <TriageCard
            result={result}
            onApprove={() => onApprove(result.entry.description)}
            onReject={() => onReject(result.entry.description)}
            onHold={() => onHold(result.entry.description)}
          />
        </div>
      ))}
    </div>
  );
}
