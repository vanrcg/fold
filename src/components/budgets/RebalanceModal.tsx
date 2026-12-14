import { useMemo, useState } from "react";
import { ArrowRight } from "lucide-react";
import type { Account, AccountAllocation, Category } from "../../types/domain";
import {
  formatMoney,
  getSpendableBalance,
  rebalanceEnvelopes,
} from "../../lib/finance";
import { Button } from "../ui/Button";
import { Modal } from "../ui/Modal";

interface RebalanceModalProps {
  open: boolean;
  onClose: () => void;
  account: Account | null;
  categories: Category[];
  allocations: AccountAllocation[];
  currency: string;
  onConfirm: (
    account: Account,
    allocations: AccountAllocation[],
  ) => Promise<void>;
}

export function RebalanceModal({
  open,
  onClose,
  account,
  categories,
  allocations,
  currency,
  onConfirm,
}: RebalanceModalProps) {
  const [applying, setApplying] = useState(false);

  const preview = useMemo(() => {
    if (!account) return null;
    const spendable = getSpendableBalance(
      account.total_balance,
      account.maintaining_balance,
    );
    const split = rebalanceEnvelopes(
      account.total_balance,
      account.maintaining_balance,
      allocations.map((a) => ({
        categoryId: a.category_id,
        targetPercent: a.target_percent,
      })),
    );
    const currentAllocatedSum = allocations.reduce(
      (sum, a) => sum + a.allocated_amount,
      0,
    );
    const currentUnallocated = spendable - currentAllocatedSum;

    const rows = allocations.map((a) => {
      const cat = categories.find((c) => c.id === a.category_id);
      const nextAmt = split.allocations[a.category_id] ?? 0;
      const delta = nextAmt - a.allocated_amount;
      return {
        id: a.id,
        name: cat?.name ?? "Category",
        color: cat?.color ?? "#5b7cfa",
        targetPercent: a.target_percent,
        current: a.allocated_amount,
        next: nextAmt,
        delta,
      };
    });

    return {
      spendable,
      rows,
      currentUnallocated,
      nextUnallocated: split.unallocated,
      unallocatedDelta: split.unallocated - currentUnallocated,
    };
  }, [account, allocations, categories]);

  if (!account || !preview) return null;

  const handleApply = async () => {
    setApplying(true);
    try {
      await onConfirm(account, allocations);
      onClose();
    } finally {
      setApplying(false);
    }
  };

  return (
    <Modal
      open={open}
      onClose={onClose}
      title={`Rebalance · ${account.name}`}
      subtitle={`Redistributes ${formatMoney(preview.spendable, currency)} spendable to match your target percentages.`}
      footer={
        <>
          <Button variant="secondary" size="sm" onClick={onClose}>
            Cancel
          </Button>
          <Button
            variant="primary"
            size="sm"
            disabled={applying}
            onClick={handleApply}
          >
            {applying ? "Applying..." : "Apply rebalance"}
          </Button>
        </>
      }
    >
      <div className="space-y-2.5">
        {preview.rows.map((row) => (
          <div
            key={row.id}
            className="flex items-center justify-between gap-3 rounded-[var(--radius-md)] bg-[var(--bg-subtle)]/70 px-3.5 py-2.5 text-xs"
          >
            <div className="flex items-center gap-2 min-w-0">
              <span
                className="h-2.5 w-2.5 shrink-0 rounded-full"
                style={{ backgroundColor: row.color }}
              />
              <span className="truncate font-medium text-[var(--fg-primary)]">
                {row.name}
              </span>
              <span className="font-money text-[11px] text-[var(--fg-muted)]">
                {row.targetPercent}%
              </span>
            </div>

            <div className="flex items-center gap-2 shrink-0 font-money">
              <span className="text-[var(--fg-muted)]">
                {formatMoney(row.current, currency)}
              </span>
              <ArrowRight className="h-3 w-3 text-[var(--fg-muted)]" />
              <span className="font-semibold text-[var(--fg-primary)]">
                {formatMoney(row.next, currency)}
              </span>
              {row.delta !== 0 && (
                <span
                  className={`text-[11px] font-medium ${
                    row.delta > 0
                      ? "text-[var(--fin-income)]"
                      : "text-[var(--fin-expense)]"
                  }`}
                >
                  {row.delta > 0 ? "+" : ""}
                  {formatMoney(row.delta, currency)}
                </span>
              )}
            </div>
          </div>
        ))}

        {/* Unallocated Diff Row */}
        <div className="flex items-center justify-between gap-3 border-t border-[var(--border-subtle)] pt-3 px-1 text-xs">
          <span className="text-[var(--fg-muted)]">Unallocated</span>
          <div className="flex items-center gap-2 font-money">
            <span className="text-[var(--fg-muted)]">
              {formatMoney(preview.currentUnallocated, currency)}
            </span>
            <ArrowRight className="h-3 w-3 text-[var(--fg-muted)]" />
            <span className="font-medium text-[var(--fg-secondary)]">
              {formatMoney(preview.nextUnallocated, currency)}
            </span>
          </div>
        </div>
      </div>
    </Modal>
  );
}
