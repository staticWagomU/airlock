import type { ShortTermMemoryKind } from "@symphony/shared";
import { useState } from "react";
import { Button } from "./Button.js";
import { Card } from "./Card.js";

export interface ShortTermMemoryCreateFormProps {
  boundary: "work" | "private" | "ambiguous";
  onSubmit: (entry: {
    text: string;
    kind: ShortTermMemoryKind;
    tags?: string[];
  }) => void;
}

const KIND_OPTIONS: { label: string; value: ShortTermMemoryKind }[] = [
  { label: "Event", value: "event_context" },
  { label: "Communication", value: "communication_context" },
  { label: "Task", value: "task_context" },
  { label: "Code", value: "code_context" },
];

export function ShortTermMemoryCreateForm({
  boundary,
  onSubmit,
}: ShortTermMemoryCreateFormProps) {
  const [text, setText] = useState("");
  const [kind, setKind] = useState<ShortTermMemoryKind>("task_context");
  const [tagsInput, setTagsInput] = useState("");

  function handleSubmit() {
    const trimmed = text.trim();
    if (!trimmed) return;

    const tags = tagsInput
      .split(",")
      .map((tag) => tag.trim())
      .filter((tag) => tag.length > 0);

    onSubmit({
      text: trimmed,
      kind,
      tags: tags.length > 0 ? tags : undefined,
    });

    setText("");
    setTagsInput("");
  }

  return (
    <Card className="p-4">
      <div className="space-y-3">
        <div>
          <h2 className="text-sm font-semibold text-[#374151]">
            Short-Term Memory
          </h2>
          <p className="mt-1 text-xs text-[#9CA3AF]">
            {boundary} 境界に短期メモリを追加します
          </p>
        </div>

        <div>
          <label className="mb-1 block text-xs font-medium text-[#374151]">
            テキスト
          </label>
          <textarea
            value={text}
            onChange={(event) => setText(event.target.value)}
            placeholder="例: 14時からの定例で決まった方針メモ"
            className="min-h-24 w-full rounded-xl border border-[#E5E7EB] px-3 py-2 text-sm text-[#374151] outline-none transition-colors focus:border-[#93B5E1]"
          />
        </div>

        <div>
          <label className="mb-1 block text-xs font-medium text-[#374151]">
            種別
          </label>
          <div className="flex flex-wrap gap-2">
            {KIND_OPTIONS.map((opt) => (
              <button
                key={opt.value}
                type="button"
                className={`rounded-full border px-3 py-1 text-xs transition-colors cursor-pointer ${
                  kind === opt.value
                    ? "border-[#93B5E1] bg-[#F0F6FF] text-[#374151]"
                    : "border-[#E5E7EB] bg-transparent text-[#9CA3AF] hover:bg-[#F0F6FF]"
                }`}
                onClick={() => setKind(opt.value)}
              >
                {opt.label}
              </button>
            ))}
          </div>
        </div>

        <div>
          <label className="mb-1 block text-xs font-medium text-[#374151]">
            タグ（任意）
          </label>
          <input
            type="text"
            value={tagsInput}
            onChange={(event) => setTagsInput(event.target.value)}
            placeholder="例: meeting, backend, design"
            className="w-full rounded-xl border border-[#E5E7EB] px-3 py-2 text-sm text-[#374151] outline-none transition-colors focus:border-[#93B5E1]"
          />
        </div>

        <div className="flex items-center justify-end">
          <Button
            variant="cta"
            onClick={handleSubmit}
            disabled={text.trim().length === 0}
          >
            メモリを保存
          </Button>
        </div>
      </div>
    </Card>
  );
}
