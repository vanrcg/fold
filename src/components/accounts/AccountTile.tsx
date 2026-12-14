import { Lock, Smartphone, Wallet } from "lucide-react";
import type { Centavos } from "../../types/domain";
import { formatMoney, getSpendableBalance } from "../../lib/finance";

interface AccountTileProps {
  kind: "wallet" | "e_wallet";
  name: string;
  provider?: string;
  totalBalance: Centavos;
  maintainingBalance?: Centavos;
  selected?: boolean;
  currency?: string;
  onClick?: () => void;
}

export function AccountTile({
  kind,
  name,
  provider,
  totalBalance,
  maintainingBalance = 0,
  selected = false,
  currency = "PHP",
  onClick,
}: AccountTileProps) {
  const spendable = getSpendableBalance(totalBalance, maintainingBalance);
  const Icon = kind === "wallet" ? Wallet : Smartphone;

  return (
    <div
      role={onClick ? "button" : undefined}
      tabIndex={onClick ? 0 : undefined}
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
      className={`flex flex-col justify-between gap-4 rounded-[var(--radius-lg)] bg-[var(--bg-surface)] p-4.5 transition-all duration-250 ease-smooth ${
        selected
          ? "border border-[var(--accent)]/40 shadow-[var(--shadow-md),var(--shadow-focus)] -translate-y-0.5"
          : "border border-[var(--border-subtle)] shadow-[var(--shadow-sm)] hover:-translate-y-0.5 hover:border-[var(--border-strong)]"
      } ${onClick ? "cursor-pointer" : ""}`}
    >
      <div className="flex items-center gap-3 min-w-0">
        <div
          className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-[var(--radius-md)] ${
            kind === "wallet"
              ? "bg-[var(--fin-income-bg)] text-[var(--fin-income)]"
              : "bg-[var(--fin-transfer-bg)] text-[var(--fin-transfer)]"
          }`}
        >
          <Icon className="h-4 w-4" />
        </div>
        <div className="min-w-0">
          <h3 className="truncate text-sm font-medium text-[var(--fg-primary)]">
            {name}
          </h3>
          <p className="text-xs text-[var(--fg-muted)]">
            {provider || (kind === "wallet" ? "Cash" : "E-Wallet")}
          </p>
        </div>
      </div>

      <div className="flex items-end justify-between gap-2 pt-1">
        <div>
          <span className="block text-[11px] text-[var(--fg-muted)]">
            Spendable
          </span>
          <span className="font-money text-base font-semibold text-[var(--fg-primary)]">
            {formatMoney(spendable, currency)}
          </span>
        </div>

        <div className="text-right text-xs">
          <span className="block font-money text-[var(--fg-secondary)]">
            {formatMoney(totalBalance, currency)}
          </span>
          {maintainingBalance > 0 && (
            <span className="inline-flex items-center gap-1 font-money text-[11px] text-[var(--fin-warning)]">
              <Lock className="h-2.5 w-2.5" />
              {formatMoney(maintainingBalance, currency)}
            </span>
          )}
        </div>
      </div>
    </div>
  );
}
