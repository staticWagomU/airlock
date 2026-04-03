import type { Boundary } from "@symphony/shared";
import { useState } from "react";
import { Button } from "./Button.js";
import { Card } from "./Card.js";

export interface AmbientCaptureFormProps {
  defaultBoundary: Boundary;
  enabled?: boolean;
  onSubmit: (input: string, boundary: Boundary) => Promise<void> | void;
}

const BOUNDARY_OPTIONS: { label: string; value: Boundary }[] = [
  { label: "Work", value: "work" },
  { label: "Private", value: "private" },
  { label: "Ambiguous", value: "ambiguous" },
];

export function AmbientCaptureForm({
  defaultBoundary,
  enabled = true,
  onSubmit,
}: AmbientCaptureFormProps) {
  const [boundary, setBoundary] = useState<Boundary>(defaultBoundary);
  const [input, setInput] = useState("");

  async function handleSubmit() {
    const trimmed = input.trim();
    if (!trimmed) return;
    await onSubmit(trimmed, boundary);
    setInput("");
  }

  return (
    <Card className="p-4">
      <div className="space-y-3">
        <div>
          <h2 className="text-sm font-semibold text-[#374151]">
            Quick Capture
          </h2>
          <p className="mt-1 text-xs text-[#9CA3AF]">
            軽量テキストを ambient task として取り込みます
          </p>
        </div>

        <div className="flex flex-wrap gap-2">
          {BOUNDARY_OPTIONS.map((opt) => (
            <button
              key={opt.value}
              type="button"
              className={`rounded-full border px-3 py-1 text-xs transition-colors cursor-pointer ${
                boundary === opt.value
                  ? "border-[#93B5E1] bg-[#F0F6FF] text-[#374151]"
                  : "border-[#E5E7EB] bg-transparent text-[#9CA3AF] hover:bg-[#F0F6FF]"
              }`}
              onClick={() => setBoundary(opt.value)}
            >
              {opt.label}
            </button>
          ))}
        </div>

        <textarea
          value={input}
          onChange={(event) => setInput(event.target.value)}
          placeholder="例: 返信が必要そうなSlackを確認する"
          className="min-h-24 w-full rounded-xl border border-[#E5E7EB] px-3 py-2 text-sm text-[#374151] outline-none transition-colors focus:border-[#93B5E1]"
        />

        <div className="flex items-center justify-between gap-3">
          <p className="text-xs text-[#9CA3AF]">
            {enabled
              ? "Electron では Local Control Plane に保存されます"
              : "ブラウザ単体では取り込みは無効です"}
          </p>
          <Button
            variant="cta"
            onClick={() => void handleSubmit()}
            disabled={!enabled}
          >
            取り込む
          </Button>
        </div>
      </div>
    </Card>
  );
}
