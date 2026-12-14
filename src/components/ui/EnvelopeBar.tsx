import { motion } from "motion/react";
import type { Centavos } from "../../types/domain";
import { formatMoney } from "../../lib/finance";
import { SPRING_SOFT } from "../../lib/motion";
import { AnimatedMoney } from "./AnimatedMoney";
import { Badge } from "./Badge";

interface EnvelopeBarProps {
  name: string;
  color?: string;
  targetPercent: number;
  allocatedAmount: Centavos;
  targetAmount: Centavos;
  currency?: string;
  onClick?: () => void;
}

export function EnvelopeBar({
  name,
  color = "var(--accent)",
  targetPercent,
  allocatedAmount,
  targetAmount,
  currency = "PHP",
  onClick,
}: EnvelopeBarProps) {
  const isOverspent = allocatedAmount < 0;
  const ratio =
    targetAmount > 0
      ? Math.max(0, Math.min(100, (allocatedAmount / targetAmount) * 100))
      : 0;

  return (
    <div
      role={onClick ? "button" : undefined}
      tabIndex={onClick ? 0 : undefined}
      title={onClick ? `Click to record expense from ${name}` : undefined}
      onClick={onClick}
      onKeyDown={
        onClick
          ? (e) => {
              if (e.key === "Enter" || e.key === " ") {
                e.preventDefault();
                onClick();
              }
            }
          : undefined
      }
      className={`space-y-2 ${
        onClick
          ? "-mx-2 rounded-[var(--radius-sm)] px-2 py-1.5 transition-colors hover:bg-[var(--bg-hover)] cursor-pointer"
          : ""
      }`}
    >
      <div className="flex items-center justify-between gap-3 text-[13px]">
        <div className="flex items-center gap-2 min-w-0">
          <span
            className="h-2 w-2 shrink-0 rounded-full"
            style={{
              backgroundColor: isOverspent ? "var(--fin-expense)" : color,
            }}
          />
          <span className="truncate font-medium text-[var(--fg-primary)]">
            {name}
          </span>
          <span className="font-money text-xs text-[var(--fg-muted)]">
            {targetPercent}%
          </span>
          {isOverspent && <Badge tone="expense">Overspent</Badge>}
        </div>

        <div className="flex items-baseline gap-1.5 shrink-0 font-money">
          <AnimatedMoney
            value={allocatedAmount}
            currency={currency}
            className={`text-[13px] font-medium ${
              isOverspent
                ? "text-[var(--fin-expense)]"
                : "text-[var(--fg-primary)]"
            }`}
          />
          <span className="text-xs text-[var(--fg-muted)]">
            of {formatMoney(targetAmount, currency)}
          </span>
        </div>
      </div>

      <div className="h-2 w-full overflow-hidden rounded-full bg-[var(--bg-subtle)]">
        <motion.div
          initial={{ width: 0 }}
          animate={{ width: `${isOverspent ? 100 : ratio}%` }}
          transition={SPRING_SOFT}
          className="h-full rounded-full"
          style={{
            backgroundColor: isOverspent ? "var(--fin-expense)" : color,
          }}
        />
      </div>
    </div>
  );
}
