import type { MemoryEntry } from "@symphony/shared";
import { Button } from "./Button.js";
import { Card } from "./Card.js";

export interface MemoryViewerProps {
  entries: MemoryEntry[];
  onDelete?: (key: string) => void;
}

function truncate(text: string, maxLen: number): string {
  return text.length > maxLen ? `${text.slice(0, maxLen)}...` : text;
}

function formatTimestamp(ts: number): string {
  return new Date(ts).toLocaleString("ja-JP", {
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
  });
}

export function MemoryViewer({ entries, onDelete }: MemoryViewerProps) {
  if (entries.length === 0) {
    return (
      <div className="space-y-4">
        <h2 className="text-base font-semibold text-[#374151]">Memory</h2>
        <div className="flex items-center justify-center py-16">
          <p className="text-sm text-[#9CA3AF]">メモリは空です</p>
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-4">
      <h2 className="text-base font-semibold text-[#374151]">
        Memory
        <span className="ml-2 text-sm font-normal text-[#9CA3AF]">
          {entries.length}件
        </span>
      </h2>
      <Card className="overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left text-sm">
            <thead>
              <tr className="border-b border-[#E5E7EB] bg-[#F0F6FF]">
                <th className="px-4 py-3 text-xs font-medium text-[#9CA3AF]">
                  Key
                </th>
                <th className="px-4 py-3 text-xs font-medium text-[#9CA3AF]">
                  Value
                </th>
                <th className="px-4 py-3 text-xs font-medium text-[#9CA3AF]">
                  Repo
                </th>
                <th className="px-4 py-3 text-xs font-medium text-[#9CA3AF]">
                  Tags
                </th>
                <th className="px-4 py-3 text-xs font-medium text-[#9CA3AF]">
                  更新日時
                </th>
                {onDelete && (
                  <th className="px-4 py-3 text-xs font-medium text-[#9CA3AF]">
                    操作
                  </th>
                )}
              </tr>
            </thead>
            <tbody>
              {entries.map((entry) => (
                <tr
                  key={entry.key}
                  className="border-b border-[#E5E7EB] last:border-b-0"
                >
                  <td className="px-4 py-3 font-mono text-xs text-[#374151]">
                    {entry.key}
                  </td>
                  <td className="max-w-[200px] px-4 py-3 text-xs text-[#374151]">
                    {truncate(entry.value, 60)}
                  </td>
                  <td className="px-4 py-3 text-xs text-[#9CA3AF]">
                    {entry.repo ?? "-"}
                  </td>
                  <td className="px-4 py-3">
                    {entry.tags && entry.tags.length > 0 ? (
                      <div className="flex flex-wrap gap-1">
                        {entry.tags.map((tag) => (
                          <span
                            key={tag}
                            className="inline-block rounded-full bg-[#F0F6FF] px-2 py-0.5 text-xs text-[#93B5E1]"
                          >
                            {tag}
                          </span>
                        ))}
                      </div>
                    ) : (
                      <span className="text-xs text-[#9CA3AF]">-</span>
                    )}
                  </td>
                  <td className="px-4 py-3 text-xs text-[#9CA3AF]">
                    {formatTimestamp(entry.updatedAt)}
                  </td>
                  {onDelete && (
                    <td className="px-4 py-3">
                      <Button
                        variant="outline"
                        className="!px-2 !py-1 !text-xs text-[#DC2626]"
                        onClick={() => onDelete(entry.key)}
                      >
                        削除
                      </Button>
                    </td>
                  )}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </Card>
    </div>
  );
}
