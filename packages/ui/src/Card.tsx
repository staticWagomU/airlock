import type { ReactNode } from "react";

export interface CardProps {
  children: ReactNode;
  className?: string;
  onClick?: () => void;
}

export function Card({ children, className = "", onClick }: CardProps) {
  const baseClass = `rounded-2xl border border-[#E5E7EB] bg-white shadow-[0_1px_2px_rgba(0,0,0,0.03)] ${className}`;

  if (onClick) {
    return (
      <button
        type="button"
        className={`${baseClass} cursor-pointer text-left hover:shadow-[0_2px_8px_rgba(0,0,0,0.06)] transition-shadow duration-200 w-full`}
        onClick={onClick}
      >
        {children}
      </button>
    );
  }

  return <div className={baseClass}>{children}</div>;
}
