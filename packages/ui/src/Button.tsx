import type { ReactNode } from "react";

export interface ButtonProps {
  variant: "outline" | "cta" | "triage";
  children: ReactNode;
  onClick?: () => void;
  keyHint?: string;
  disabled?: boolean;
  className?: string;
}

const baseStyles =
  "inline-flex items-center justify-center gap-2 font-medium transition-all duration-200 focus:outline-none focus:ring-2 focus:ring-offset-2 disabled:opacity-50 disabled:cursor-not-allowed cursor-pointer";

const variantStyles: Record<ButtonProps["variant"], string> = {
  outline:
    "rounded-lg border border-[#D1D5DB] bg-transparent px-4 py-2 text-sm text-[#374151] hover:bg-[#F0F6FF] focus:ring-[#93B5E1]",
  cta: "rounded-[20px] border-none bg-[#F2918C] px-6 py-2.5 text-sm text-white hover:bg-[#e87e78] focus:ring-[#F2918C]",
  triage:
    "rounded-full border border-[#D1D5DB] bg-transparent px-4 py-2 text-sm text-[#374151] hover:bg-[#F0F6FF] focus:ring-[#93B5E1]",
};

export function Button({
  variant,
  children,
  onClick,
  keyHint,
  disabled = false,
  className = "",
}: ButtonProps) {
  return (
    <button
      type="button"
      className={`${baseStyles} ${variantStyles[variant]} ${className}`}
      onClick={onClick}
      disabled={disabled}
    >
      {keyHint && (
        <kbd className="rounded border border-[#E5E7EB] bg-[#F0F6FF] px-1.5 py-0.5 font-mono text-xs text-[#9CA3AF]">
          {keyHint}
        </kbd>
      )}
      {children}
    </button>
  );
}
