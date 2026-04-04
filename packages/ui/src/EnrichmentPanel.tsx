import { useState } from "react";

export interface EnrichmentPanelProps {
  enrichment?: {
    summary?: string;
    goal?: string;
    dueDateCandidate?: string;
    nextActions?: string[];
    relatedLinks?: string[];
    replyDraft?: string;
    researchMemo?: string;
    confidence?: number;
    generatedAt?: string;
  };
}

function SectionLabel({ children }: { children: string }) {
  return (
    <p className="text-xs font-medium text-[#9CA3AF] tracking-wide">
      {children}
    </p>
  );
}

export function EnrichmentPanel({ enrichment }: EnrichmentPanelProps) {
  const [memoExpanded, setMemoExpanded] = useState(false);

  if (!enrichment) {
    return (
      <div className="rounded-2xl border border-[#E5E7EB] bg-white p-6">
        <div className="flex items-center justify-center py-8">
          <p className="text-sm text-[#9CA3AF]">Enrichment なし</p>
        </div>
      </div>
    );
  }

  return (
    <div className="rounded-2xl border border-[#E5E7EB] bg-white p-6 space-y-5">
      {/* Summary */}
      {enrichment.summary && (
        <div>
          <SectionLabel>要約</SectionLabel>
          <p className="mt-1 text-sm leading-relaxed text-[#374151]">
            {enrichment.summary}
          </p>
        </div>
      )}

      {/* Goal */}
      {enrichment.goal && (
        <div className="rounded-xl bg-[#F0F6FF] px-4 py-3">
          <SectionLabel>ゴール</SectionLabel>
          <p className="mt-1 text-sm text-[#374151]">{enrichment.goal}</p>
        </div>
      )}

      {/* Due date candidate */}
      {enrichment.dueDateCandidate && (
        <div>
          <SectionLabel>期日候補</SectionLabel>
          <p className="mt-1 text-sm text-[#374151]">
            <span className="mr-1.5" aria-hidden="true">
              &#128197;
            </span>
            {enrichment.dueDateCandidate}
          </p>
        </div>
      )}

      {/* Next actions */}
      {enrichment.nextActions && enrichment.nextActions.length > 0 && (
        <div>
          <SectionLabel>次のアクション</SectionLabel>
          <ol className="mt-1 space-y-1 pl-5 list-decimal text-sm text-[#374151]">
            {enrichment.nextActions.map((action, i) => (
              <li key={`action-${i}`}>{action}</li>
            ))}
          </ol>
        </div>
      )}

      {/* Related links */}
      {enrichment.relatedLinks && enrichment.relatedLinks.length > 0 && (
        <div>
          <SectionLabel>関連リンク</SectionLabel>
          <ul className="mt-1 space-y-1">
            {enrichment.relatedLinks.map((link, i) => (
              <li key={`link-${i}`}>
                <a
                  href={link}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="text-sm text-[#93B5E1] underline underline-offset-2 hover:text-[#7A9DC9] break-all"
                >
                  {link}
                </a>
              </li>
            ))}
          </ul>
        </div>
      )}

      {/* Reply draft */}
      {enrichment.replyDraft && (
        <div>
          <SectionLabel>返信ドラフト</SectionLabel>
          <div className="mt-1 border-l-2 border-[#93B5E1] pl-4 py-2 bg-[#FAFBFC] rounded-r-lg">
            <p className="text-sm italic text-[#374151] whitespace-pre-wrap leading-relaxed">
              {enrichment.replyDraft}
            </p>
          </div>
        </div>
      )}

      {/* Research memo (expandable) */}
      {enrichment.researchMemo && (
        <div>
          <div className="flex items-center gap-2">
            <SectionLabel>調査メモ</SectionLabel>
            <button
              type="button"
              className="text-xs text-[#93B5E1] hover:text-[#7A9DC9] cursor-pointer transition-colors"
              onClick={() => setMemoExpanded(!memoExpanded)}
            >
              {memoExpanded ? "閉じる" : "詳細を表示"}
            </button>
          </div>
          {memoExpanded && (
            <div className="mt-2 rounded-xl bg-[#F9FAFB] p-4">
              <p className="text-sm text-[#374151] whitespace-pre-wrap leading-relaxed">
                {enrichment.researchMemo}
              </p>
            </div>
          )}
        </div>
      )}

      {/* Footer: confidence + generated at */}
      <div className="flex items-center justify-between pt-2 border-t border-[#F0F0F0]">
        {enrichment.confidence !== undefined && (
          <div>
            <SectionLabel>信頼度</SectionLabel>
            <span className="mt-0.5 inline-block rounded-full bg-[#F0F6FF] px-2.5 py-0.5 text-xs font-medium text-[#374151]">
              {Math.round(enrichment.confidence * 100)}%
            </span>
          </div>
        )}
        {enrichment.generatedAt && (
          <p className="text-xs text-[#9CA3AF]">
            AI が生成 &middot; {enrichment.generatedAt}
          </p>
        )}
      </div>
    </div>
  );
}
