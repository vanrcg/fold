import type { ReactNode } from "react";

export type BadgeTone = "neutral" | "income" | "expense" | "warning" | "transfer";

interface BadgeProps {
  tone?: BadgeTone;
  children: ReactNode;
  className?: string;
}

const TONE_CLASSES: Record<BadgeTone, string> = {
  neutral: "bg-[var(--bg-subtle)] text-[var(--fg-secondary)]",
  income: "bg-[var(--fin-income-bg)] text-[var(--fin-income)]",
  expense: "bg-[var(--fin-expense-bg)] text-[var(--fin-expense)]",
  warning: "bg-[var(--fin-warning-bg)] text-[var(--fin-warning)]",
  transfer: "bg-[var(--fin-transfer-bg)] text-[var(--fin-transfer)]",
};

export function Badge({
  tone = "neutral",
  children,
  className = "",
}: BadgeProps) {
  return (
    <span
      className={`inline-flex items-center gap-1 rounded-[var(--radius-full)] px-2.5 py-0.5 text-[11px] font-medium leading-4 ${TONE_CLASSES[tone]} ${className}`}
    >
      {children}
    </span>
  );
}
