import type React from "react";

// Design mapping aligned with persona.md design system
// Work = primary blue (productive, professional)
// Private = warm coral/CTA (personal, distinct)
// Ambiguous = warning orange (needs attention)
const BOUNDARY_STYLES = {
  work: {
    bg: "#EBF0F7",
    border: "#93B5E1",
    text: "#4A6FA5",
    label: "Work",
    labelJa: "仕事",
  },
  private: {
    bg: "#FEF0EF",
    border: "#F2918C",
    text: "#C4635E",
    label: "Private",
    labelJa: "私用",
  },
  ambiguous: {
    bg: "#FFF8EE",
    border: "#FFD6A5",
    text: "#B8860B",
    label: "Ambiguous",
    labelJa: "未分類",
  },
} as const;

// Confidence indicator: high = solid, medium = dashed border, low = dotted border
const CONFIDENCE_BORDER = {
  high: "solid",
  medium: "dashed",
  low: "dotted",
} as const;

export interface BoundaryBadgeProps {
  boundary: "work" | "private" | "ambiguous";
  confidence?: "high" | "medium" | "low";
  showJapanese?: boolean;
  size?: "sm" | "md";
  onClick?: () => void;
}

export function BoundaryBadge({
  boundary,
  confidence,
  showJapanese = false,
  size = "sm",
  onClick,
}: BoundaryBadgeProps): React.ReactElement {
  const style = BOUNDARY_STYLES[boundary];
  const borderStyle = confidence ? CONFIDENCE_BORDER[confidence] : "solid";
  const sizeClass =
    size === "sm" ? "text-xs px-2 py-0.5" : "text-sm px-3 py-1";
  const cursorClass = onClick ? "cursor-pointer hover:opacity-80" : "";

  return (
    <span
      className={`inline-flex items-center gap-1 rounded-full font-medium ${sizeClass} ${cursorClass}`}
      style={{
        backgroundColor: style.bg,
        borderWidth: "1.5px",
        borderStyle,
        borderColor: style.border,
        color: style.text,
      }}
      onClick={onClick}
      role={onClick ? "button" : undefined}
    >
      {showJapanese ? style.labelJa : style.label}
      {confidence && confidence !== "high" && (
        <span className="text-[10px] opacity-70">({confidence})</span>
      )}
    </span>
  );
}
