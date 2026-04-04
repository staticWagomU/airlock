export interface EvidenceListProps {
  evidence: Array<{
    sourceKind: string;
    sourceRef?: string;
    excerpt?: string;
    rationale?: string;
  }>;
}

const SOURCE_KIND_STYLES: Record<
  string,
  { label: string; bg: string; text: string }
> = {
  email: { label: "Email", bg: "#E0EDFB", text: "#3B82F6" },
  slack: { label: "Slack", bg: "#EDE9FE", text: "#7C3AED" },
  calendar: { label: "Calendar", bg: "#D1FAE5", text: "#059669" },
  line_works: { label: "LINE WORKS", bg: "#CCFBF1", text: "#0D9488" },
  todo_text: { label: "Todo", bg: "#F3F4F6", text: "#6B7280" },
  manual: { label: "手動", bg: "#F3F4F6", text: "#6B7280" },
  system: { label: "System", bg: "#F9FAFB", text: "#9CA3AF" },
};

function getSourceStyle(kind: string) {
  return (
    SOURCE_KIND_STYLES[kind] ?? {
      label: kind,
      bg: "#F3F4F6",
      text: "#6B7280",
    }
  );
}

function isUrlLike(s: string): boolean {
  return /^https?:\/\//.test(s) || s.startsWith("/");
}

function SourceBadge({ kind }: { kind: string }) {
  const style = getSourceStyle(kind);
  return (
    <span
      className="inline-block rounded-full px-2.5 py-0.5 text-xs font-medium"
      style={{ backgroundColor: style.bg, color: style.text }}
    >
      {style.label}
    </span>
  );
}

export function EvidenceList({ evidence }: EvidenceListProps) {
  if (evidence.length === 0) {
    return (
      <div className="space-y-3">
        <h3 className="text-xs font-medium text-[#9CA3AF] tracking-wide">
          エビデンス
        </h3>
        <div className="flex items-center justify-center py-8">
          <p className="text-sm text-[#9CA3AF]">エビデンスなし</p>
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-3">
      <h3 className="text-xs font-medium text-[#9CA3AF] tracking-wide">
        エビデンス
        <span className="ml-1.5 text-[#9CA3AF] font-normal">
          {evidence.length}件
        </span>
      </h3>

      <div className="space-y-2">
        {evidence.map((item, i) => (
          <div
            key={`evidence-${i}`}
            className="rounded-2xl border border-[#E5E7EB] bg-white p-4 space-y-2"
          >
            {/* Source badge */}
            <SourceBadge kind={item.sourceKind} />

            {/* Source reference */}
            {item.sourceRef && (
              <p
                className={`text-xs text-[#9CA3AF] break-all ${
                  isUrlLike(item.sourceRef) ? "font-mono" : ""
                }`}
              >
                {item.sourceRef}
              </p>
            )}

            {/* Excerpt */}
            {item.excerpt && (
              <div className="border-l-2 border-[#E5E7EB] bg-[#FAFBFC] pl-3 py-2 rounded-r-lg">
                <p className="text-xs text-[#374151] whitespace-pre-wrap leading-relaxed">
                  {item.excerpt}
                </p>
              </div>
            )}

            {/* Rationale */}
            {item.rationale && (
              <p className="text-xs italic text-[#9CA3AF]">
                {item.rationale}
              </p>
            )}
          </div>
        ))}
      </div>
    </div>
  );
}
