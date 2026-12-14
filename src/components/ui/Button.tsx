import type { ButtonHTMLAttributes, ReactNode } from "react";

export type ButtonVariant = "primary" | "secondary" | "ghost" | "danger";
export type ButtonSize = "sm" | "md";

interface ButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: ButtonVariant;
  size?: ButtonSize;
  leftIcon?: ReactNode;
}

const VARIANT_CLASSES: Record<ButtonVariant, string> = {
  primary:
    "bg-[var(--btn-primary-bg)] text-[var(--btn-primary-fg)] hover:bg-[var(--btn-primary-hover)] border border-transparent shadow-[var(--shadow-sm)]",
  secondary:
    "bg-[var(--btn-secondary-bg)] text-[var(--fg-primary)] hover:bg-[var(--btn-secondary-hover)] border border-[var(--btn-secondary-border)] shadow-[var(--shadow-sm)]",
  ghost:
    "bg-transparent text-[var(--fg-secondary)] hover:text-[var(--fg-primary)] hover:bg-[var(--bg-hover)] border border-transparent",
  danger:
    "bg-[var(--fin-expense)] text-white hover:opacity-92 border border-transparent shadow-[var(--shadow-sm)]",
};

const SIZE_CLASSES: Record<ButtonSize, string> = {
  sm: "h-8 px-3.5 text-xs gap-1.5 rounded-[var(--radius-full)]",
  md: "h-10 px-4 text-sm gap-2 rounded-[var(--radius-full)]",
};

export function Button({
  variant = "primary",
  size = "md",
  leftIcon,
  className = "",
  children,
  ...props
}: ButtonProps) {
  return (
    <button
      className={`inline-flex items-center justify-center font-medium transition-all duration-200 ease-smooth active:scale-[0.98] cursor-pointer disabled:opacity-45 disabled:pointer-events-none focus-visible:outline-none focus-visible:shadow-[var(--shadow-focus)] ${VARIANT_CLASSES[variant]} ${SIZE_CLASSES[size]} ${className}`}
      {...props}
    >
      {leftIcon}
      {children}
    </button>
  );
}
