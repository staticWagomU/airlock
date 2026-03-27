import type { TriageResult } from "@symphony/shared";
import { useState } from "react";
import { Button } from "./Button.js";
import { Card } from "./Card.js";

export interface TriageCardProps {
  result: TriageResult;
  onApprove: () => void;
  onReject: () => void;
  onHold: () => void;
}

const confidenceLabel: Record<TriageResult["confidence"], string> = {
  high: "確信度: 高",
  medium: "確信度: 中",
  low: "確信度: 低",
};

export function TriageCard({
  result,
  onApprove,
  onReject,
  onHold,
}: TriageCardProps) {
  const [expanded, setExpanded] = useState(false);

  return (
    <Card className="p-4">
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0 flex-1">
          <p className="text-sm font-medium text-[#374151]">
            {result.entry.description}
          </p>
          <p className="mt-1 text-xs text-[#9CA3AF]">
            提案: {result.suggestion === "ai" ? "AI実行" : "手動対応"} /{" "}
            {confidenceLabel[result.confidence]}
          </p>
        </div>
      </div>

      {expanded && (
        <div className="mt-3 rounded-lg bg-[#F0F6FF] p-3 text-xs text-[#374151]">
          <p>{result.reason}</p>
          {result.entry.repo && (
            <p className="mt-1 text-[#9CA3AF]">
              リポジトリ: {result.entry.repo}
            </p>
          )}
        </div>
      )}

      <div className="mt-3 flex items-center gap-2">
        <Button variant="triage" keyHint="[A]" onClick={onApprove}>
          AI実行
        </Button>
        <Button variant="triage" keyHint="[R]" onClick={onReject}>
          自分でやる
        </Button>
        <Button variant="triage" keyHint="[P]" onClick={onHold}>
          保留
        </Button>
        <button
          type="button"
          className="ml-auto text-xs text-[#9CA3AF] hover:text-[#374151] transition-colors cursor-pointer"
          onClick={() => setExpanded((prev) => !prev)}
        >
          {expanded ? "閉じる" : "詳細"}
        </button>
      </div>
    </Card>
  );
}
