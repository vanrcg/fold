import type { InputHTMLAttributes, Ref } from "react";

interface InputProps extends InputHTMLAttributes<HTMLInputElement> {
  ref?: Ref<HTMLInputElement>;
  label?: string;
  hint?: string;
  error?: string;
  prefixText?: string;
  mono?: boolean;
}

export function Input({
  ref,
  label,
  hint,
  error,
  prefixText,
  mono = false,
  id,
  className = "",
  ...props
}: InputProps) {
  const inputId =
    id ?? (label ? label.toLowerCase().replace(/\s+/g, "-") : undefined);
  return (
    <div className="flex flex-col gap-1.5">
      {label && (
        <label
          htmlFor={inputId}
          className="text-xs font-medium text-[var(--fg-secondary)]"
        >
          {label}
        </label>
      )}
      <div className="relative flex items-center">
        {prefixText && (
          <span className="pointer-events-none absolute left-3.5 text-sm font-medium text-[var(--fg-muted)] font-money">
            {prefixText}
          </span>
        )}
        <input
          ref={ref}
          id={inputId}
          className={`h-10 w-full rounded-[var(--radius-md)] bg-[var(--input-bg)] border px-3.5 text-sm text-[var(--fg-primary)] placeholder:text-[var(--fg-muted)] transition-all duration-200 ease-smooth focus:outline-none focus:bg-[var(--bg-surface)] focus:border-[var(--input-focus)] focus:shadow-[var(--shadow-focus)] ${
            error ? "border-[var(--fin-expense)]" : "border-[var(--input-border)]"
          } ${prefixText ? "pl-8" : ""} ${mono ? "font-money" : ""} ${className}`}
          {...props}
        />
      </div>
      {error ? (
        <p className="text-xs text-[var(--fin-expense)]">{error}</p>
      ) : hint ? (
        <p className="text-xs text-[var(--fg-muted)]">{hint}</p>
      ) : null}
    </div>
  );
}
