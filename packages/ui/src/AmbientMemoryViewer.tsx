import type {
  Boundary,
  LongTermMemoryEntry,
  MemoryTier,
  ShortTermMemoryEntry,
} from "@symphony/shared";
import { Card } from "./Card.js";

export interface AmbientMemoryViewerProps {
  selectedBoundary: Boundary;
  selectedTier: MemoryTier;
  shortTermEntries: ShortTermMemoryEntry[];
  longTermEntries: LongTermMemoryEntry[];
  onBoundaryChange: (boundary: Boundary) => void;
  onTierChange: (tier: MemoryTier) => void;
}

const BOUNDARY_OPTIONS: { label: string; value: Boundary }[] = [
  { label: "Work", value: "work" },
  { label: "Private", value: "private" },
  { label: "Ambiguous", value: "ambiguous" },
];

const TIER_OPTIONS: { label: string; value: MemoryTier }[] = [
  { label: "Short Term", value: "short_term" },
  { label: "Long Term", value: "long_term" },
];

function formatTimestamp(ts: string): string {
  return new Date(ts).toLocaleString("ja-JP", {
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
  });
}

export function AmbientMemoryViewer({
  selectedBoundary,
  selectedTier,
  shortTermEntries,
  longTermEntries,
  onBoundaryChange,
  onTierChange,
}: AmbientMemoryViewerProps) {
  const isShortTerm = selectedTier === "short_term";
  const entries = isShortTerm ? shortTermEntries : longTermEntries;

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap gap-2">
        {BOUNDARY_OPTIONS.map((opt) => (
          <button
            key={opt.value}
            type="button"
            className={`rounded-full border px-3 py-1 text-xs transition-colors cursor-pointer ${
              selectedBoundary === opt.value
                ? "border-[#93B5E1] bg-[#F0F6FF] text-[#374151]"
                : "border-[#E5E7EB] bg-transparent text-[#9CA3AF] hover:bg-[#F0F6FF]"
            }`}
            onClick={() => onBoundaryChange(opt.value)}
          >
            {opt.label}
          </button>
        ))}
      </div>

      <div className="flex flex-wrap gap-2">
        {TIER_OPTIONS.map((opt) => (
          <button
            key={opt.value}
            type="button"
            className={`rounded-full border px-3 py-1 text-xs transition-colors cursor-pointer ${
              selectedTier === opt.value
                ? "border-[#93B5E1] bg-[#F0F6FF] text-[#374151]"
                : "border-[#E5E7EB] bg-transparent text-[#9CA3AF] hover:bg-[#F0F6FF]"
            }`}
            onClick={() => onTierChange(opt.value)}
          >
            {opt.label}
          </button>
        ))}
      </div>

      {entries.length === 0 ? (
        <div className="flex items-center justify-center py-12">
          <p className="text-sm text-[#9CA3AF]">該当メモリはまだありません</p>
        </div>
      ) : (
        <div className="space-y-3">
          {entries.map((entry) => (
            <Card key={entry.id} className="p-4">
              <div className="flex items-start justify-between gap-3">
                <div className="min-w-0 flex-1">
                  <p className="text-sm font-medium text-[#374151]">
                    {"content" in entry ? entry.content : entry.fact}
                  </p>
                  <p className="mt-1 text-xs text-[#9CA3AF]">
                    {"kind" in entry ? entry.kind : "-"}
                  </p>
                </div>
                <span className="shrink-0 text-xs text-[#9CA3AF]">
                  {formatTimestamp(entry.updatedAt)}
                </span>
              </div>
            </Card>
          ))}
        </div>
      )}
    </div>
  );
}

