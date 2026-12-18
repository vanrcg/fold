import { useEffect, useMemo, useRef, useState, type FormEvent } from "react";
import { motion } from "motion/react";
import { Plus, Trash2 } from "lucide-react";
import type {
  Account,
  AccountAllocation,
  Category,
  Centavos,
} from "../../types/domain";
import {
  deriveCappedTargetPercent,
  formatMoney,
  fromCentavos,
  getCurrencySymbol,
  getSpendableBalance,
  rebalanceEnvelopes,
  toCentavos,
  validateAllocationPercents,
} from "../../lib/finance";
import { SPRING_CRISP } from "../../lib/motion";
import { getErrorMessage, type AllocationDraft } from "../../lib/db";
import { Badge } from "../ui/Badge";
import { Button } from "../ui/Button";
import { Modal } from "../ui/Modal";

export const CATEGORY_COLOR_SWATCHES = [
  "#5b7cfa", // Slate Indigo
  "#4ec292", // Sage
  "#63aef2", // Sky
  "#a78bfa", // Soft Lavender
  "#eab354", // Warm Amber
  "#f07470", // Soft Coral
  "#e879a8", // Dusty Rose
  "#7a8899", // Cool Slate
];

type InputMode = "percent" | "amount";

interface RowState {
  categoryId: string;
  targetPercent: number;
  exactAmount: Centavos;
  amountText: string;
  amountEdited: boolean;
}

function formatAmountInput(centavos: Centavos): string {
  if (centavos <= 0) return "0";
  return centavos % 100 === 0
    ? String(centavos / 100)
    : fromCentavos(centavos).toFixed(2);
}

interface AllocationEditorModalProps {
  open: boolean;
  onClose: () => void;
  account: Account | null;
  categories: Category[];
  existingAllocations: AccountAllocation[];
  currency: string;
  onCreateCategory: (name: string, color: string) => Promise<Category>;
  onSave: (
    account: Account,
    drafts: AllocationDraft[],
    applyToBalances: boolean,
  ) => Promise<void>;
}

export function AllocationEditorModal({
  open,
  onClose,
  account,
  categories,
  existingAllocations,
  currency,
  onCreateCategory,
  onSave,
}: AllocationEditorModalProps) {
  const [rows, setRows] = useState<RowState[]>([]);
  const [inputMode, setInputMode] = useState<InputMode>("percent");
  const [applyToBalances, setApplyToBalances] = useState(true);
  const userToggledApplyRef = useRef(false);

  const [newCatName, setNewCatName] = useState("");
  const [newCatColor, setNewCatColor] = useState(CATEGORY_COLOR_SWATCHES[0]);
  const [creatingCat, setCreatingCat] = useState(false);

  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  const isFirstSetup =
    existingAllocations.length === 0 ||
    existingAllocations.every((a) => a.allocated_amount === 0);

  const spendable = account
    ? getSpendableBalance(account.total_balance, account.maintaining_balance)
    : 0;
  const currencySymbol = getCurrencySymbol(currency);

  useEffect(() => {
    if (!open || !account) return;
    const initialSplit = isFirstSetup
      ? rebalanceEnvelopes(
          account.total_balance,
          account.maintaining_balance,
          existingAllocations.map((a) => ({
            categoryId: a.category_id,
            targetPercent: a.target_percent,
          })),
        )
      : null;

    setRows(
      existingAllocations.map((a) => {
        const initialAmount = isFirstSetup
          ? (initialSplit?.allocations[a.category_id] ?? 0)
          : Math.max(0, a.allocated_amount);
        return {
          categoryId: a.category_id,
          targetPercent: a.target_percent,
          exactAmount: initialAmount,
          amountText: formatAmountInput(initialAmount),
          amountEdited: false,
        };
      }),
    );
    setInputMode("percent");
    setApplyToBalances(isFirstSetup);
    userToggledApplyRef.current = false;
    setNewCatName("");
    setNewCatColor(
      CATEGORY_COLOR_SWATCHES[categories.length % CATEGORY_COLOR_SWATCHES.length],
    );
    setError(null);
    setSaving(false);
  }, [open, account, existingAllocations, isFirstSetup, categories.length]);

  const validation = useMemo(() => validateAllocationPercents(rows), [rows]);

  const totalExactAmount = useMemo(
    () => rows.reduce((sum, r) => sum + r.exactAmount, 0),
    [rows],
  );
  const unallocatedAmount = spendable - totalExactAmount;
  const amountValid = totalExactAmount <= spendable;
  const isFormValid =
    inputMode === "amount" ? amountValid && validation.valid : validation.valid;

  const previewSplit = useMemo(() => {
    if (!account || !validation.valid) return null;
    return rebalanceEnvelopes(
      account.total_balance,
      account.maintaining_balance,
      rows,
    );
  }, [account, rows, validation.valid]);

  const assignedIds = new Set(rows.map((r) => r.categoryId));
  const unassignedCategories = categories.filter((c) => !assignedIds.has(c.id));

  const autoCheckApply = () => {
    if (!userToggledApplyRef.current) {
      setApplyToBalances(true);
    }
  };

  const handleAddRow = (categoryId: string) => {
    const remainingPct = Math.max(0, Math.floor(validation.unallocatedPercent));
    const suggestedPct = remainingPct > 0 ? Math.min(20, remainingPct) : 0;

    if (inputMode === "amount") {
      const remainingAmt = Math.max(0, spendable - totalExactAmount);
      const suggestedAmt = Math.min(
        remainingAmt,
        Math.round((spendable * suggestedPct) / 100),
      );
      const derivedPct = deriveCappedTargetPercent(
        suggestedAmt,
        spendable,
        validation.totalPercent,
      );
      setRows((prev) => [
        ...prev,
        {
          categoryId,
          targetPercent: derivedPct,
          exactAmount: suggestedAmt,
          amountText: formatAmountInput(suggestedAmt),
          amountEdited: true,
        },
      ]);
      autoCheckApply();
      return;
    }

    const suggestedAmt = Math.round((spendable * suggestedPct) / 100);
    setRows((prev) => [
      ...prev,
      {
        categoryId,
        targetPercent: suggestedPct,
        exactAmount: suggestedAmt,
        amountText: formatAmountInput(suggestedAmt),
        amountEdited: false,
      },
    ]);
  };

  const handlePercentChange = (categoryId: string, nextVal: number) => {
    const clamped = Number.isFinite(nextVal)
      ? Math.max(0, Math.min(100, Number(nextVal.toFixed(2))))
      : 0;
    const derivedAmt = Math.round((spendable * clamped) / 100);
    setRows((prev) =>
      prev.map((r) =>
        r.categoryId === categoryId
          ? {
              ...r,
              targetPercent: clamped,
              exactAmount: derivedAmt,
              amountText: formatAmountInput(derivedAmt),
              amountEdited: false,
            }
          : r,
      ),
    );
  };

  const handleExactAmountChange = (categoryId: string, rawMajor: string) => {
    if (spendable <= 0) return;
    const stripped = rawMajor.replace(/,/g, "");
    if (stripped !== "" && !/^\d*\.?\d{0,2}$/.test(stripped)) return;

    const parsed = stripped === "" || stripped === "." ? 0 : Number(stripped);
    if (!Number.isFinite(parsed) || parsed < 0) return;
    const centavos = toCentavos(parsed);

    setRows((prev) => {
      const otherPercentsSum = prev.reduce(
        (sum, r) => (r.categoryId === categoryId ? sum : sum + r.targetPercent),
        0,
      );
      const nextPercent = deriveCappedTargetPercent(
        centavos,
        spendable,
        otherPercentsSum,
      );
      return prev.map((r) =>
        r.categoryId === categoryId
          ? {
              ...r,
              amountText: rawMajor,
              exactAmount: centavos,
              amountEdited: true,
              targetPercent: nextPercent,
            }
          : r,
      );
    });
    autoCheckApply();
  };

  const handleAmountSliderChange = (categoryId: string, nextMajor: number) => {
    if (spendable <= 0 || !Number.isFinite(nextMajor)) return;
    const centavos = Math.max(0, Math.min(spendable, toCentavos(nextMajor)));
    setRows((prev) => {
      const otherPercentsSum = prev.reduce(
        (sum, r) => (r.categoryId === categoryId ? sum : sum + r.targetPercent),
        0,
      );
      const nextPercent = deriveCappedTargetPercent(
        centavos,
        spendable,
        otherPercentsSum,
      );
      return prev.map((r) =>
        r.categoryId === categoryId
          ? {
              ...r,
              amountText: formatAmountInput(centavos),
              exactAmount: centavos,
              amountEdited: true,
              targetPercent: nextPercent,
            }
          : r,
      );
    });
    autoCheckApply();
  };

  const handleRemoveRow = (categoryId: string) => {
    setRows((prev) => prev.filter((r) => r.categoryId !== categoryId));
  };

  const handleQuickCreateCategory = async () => {
    const trimmed = newCatName.trim();
    if (!trimmed) return;
    setError(null);
    setCreatingCat(true);
    try {
      const created = await onCreateCategory(trimmed, newCatColor);
      const remainingPct = Math.max(0, Math.floor(validation.unallocatedPercent));
      const suggestedPct = remainingPct > 0 ? Math.min(25, remainingPct) : 0;

      if (inputMode === "amount") {
        const remainingAmt = Math.max(0, spendable - totalExactAmount);
        const suggestedAmt = Math.min(
          remainingAmt,
          Math.round((spendable * suggestedPct) / 100),
        );
        const derivedPct = deriveCappedTargetPercent(
          suggestedAmt,
          spendable,
          validation.totalPercent,
        );
        setRows((prev) => [
          ...prev,
          {
            categoryId: created.id,
            targetPercent: derivedPct,
            exactAmount: suggestedAmt,
            amountText: formatAmountInput(suggestedAmt),
            amountEdited: true,
          },
        ]);
        autoCheckApply();
      } else {
        const suggestedAmt = Math.round((spendable * suggestedPct) / 100);
        setRows((prev) => [
          ...prev,
          {
            categoryId: created.id,
            targetPercent: suggestedPct,
            exactAmount: suggestedAmt,
            amountText: formatAmountInput(suggestedAmt),
            amountEdited: false,
          },
        ]);
      }

      setNewCatName("");
      setNewCatColor(
        CATEGORY_COLOR_SWATCHES[
          (categories.length + 1) % CATEGORY_COLOR_SWATCHES.length
        ],
      );
    } catch (err) {
      setError(getErrorMessage(err, "Could not create category."));
    } finally {
      setCreatingCat(false);
    }
  };

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (!account) return;
    if (inputMode === "amount" && !amountValid) {
      setError("Total allocated amount cannot exceed spendable balance.");
      return;
    }
    if (!validation.valid) {
      setError(validation.error ?? "Total allocation cannot exceed 100%.");
      return;
    }
    setError(null);
    setSaving(true);
    try {
      const useExactAmounts =
        inputMode === "amount" || rows.some((r) => r.amountEdited);
      const existingByCat = new Map(
        existingAllocations.map((a) => [a.category_id, a]),
      );

      const drafts: AllocationDraft[] = rows.map((r) => {
        if (!useExactAmounts) {
          return { categoryId: r.categoryId, targetPercent: r.targetPercent };
        }
        const existing = existingByCat.get(r.categoryId);
        const exactAmount =
          r.amountEdited || isFirstSetup || !existing
            ? r.exactAmount
            : existing.allocated_amount;
        return {
          categoryId: r.categoryId,
          targetPercent: r.targetPercent,
          exactAmount,
        };
      });

      await onSave(account, drafts, applyToBalances);
      onClose();
    } catch (err) {
      setError(getErrorMessage(err, "Could not save allocations."));
    } finally {
      setSaving(false);
    }
  };

  if (!account) return null;

  return (
    <Modal
      open={open}
      onClose={onClose}
      title={`Allocations · ${account.name}`}
      subtitle={`Spendable balance: ${formatMoney(spendable, currency)}`}
      footer={
        <>
          <Button variant="secondary" size="sm" onClick={onClose}>
            Cancel
          </Button>
          <Button
            variant="primary"
            size="sm"
            type="submit"
            form="allocation-editor-form"
            disabled={saving || !isFormValid}
          >
            {saving ? "Saving..." : "Save allocations"}
          </Button>
        </>
      }
    >
      <form
        id="allocation-editor-form"
        onSubmit={handleSubmit}
        className="space-y-4"
      >
        {/* Total Allocation Meter + % / Amount Mode Toggle (sticky while scrolling) */}
        <div className="sticky top-0 z-10 rounded-[var(--radius-md)] bg-[var(--bg-subtle)] p-3.5 space-y-2.5 shadow-[var(--shadow-sm)]">
          <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
            <div className="flex items-center gap-2 font-money">
              {inputMode === "percent" ? (
                <>
                  <span
                    className={`font-semibold ${
                      validation.valid
                        ? "text-[var(--fg-primary)]"
                        : "text-[var(--fin-expense)]"
                    }`}
                  >
                    {Number(validation.totalPercent.toFixed(2))}%
                  </span>
                  <Badge tone={validation.valid ? "neutral" : "expense"}>
                    {validation.valid
                      ? `${Number(validation.unallocatedPercent.toFixed(2))}% unallocated`
                      : "Over 100%"}
                  </Badge>
                </>
              ) : (
                <>
                  <span
                    className={`font-semibold ${
                      amountValid
                        ? "text-[var(--fg-primary)]"
                        : "text-[var(--fin-expense)]"
                    }`}
                  >
                    {formatMoney(totalExactAmount, currency)}
                  </span>
                  <Badge tone={amountValid ? "neutral" : "expense"}>
                    {amountValid
                      ? `${formatMoney(unallocatedAmount, currency)} unallocated`
                      : `Over by ${formatMoney(-unallocatedAmount, currency)}`}
                  </Badge>
                </>
              )}
            </div>

            <div className="inline-flex rounded-full bg-[var(--bg-surface)] p-0.5 text-[11px]">
              {(
                [
                  { id: "percent", label: "% Percent" },
                  { id: "amount", label: `${currencySymbol} Amount` },
                ] as const
              ).map((m) => (
                <button
                  key={m.id}
                  type="button"
                  disabled={m.id === "amount" && spendable <= 0}
                  title={
                    m.id === "amount" && spendable <= 0
                      ? "Add a spendable balance first to allocate by exact amount"
                      : undefined
                  }
                  onClick={() => setInputMode(m.id)}
                  className={`relative rounded-full px-2.5 py-0.5 font-medium transition-colors cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed ${
                    inputMode === m.id
                      ? "text-white"
                      : "text-[var(--fg-secondary)] hover:text-[var(--fg-primary)]"
                  }`}
                >
                  {inputMode === m.id && (
                    <motion.span
                      layoutId="alloc-input-mode"
                      transition={SPRING_CRISP}
                      className="absolute inset-0 rounded-full bg-[var(--accent)]"
                    />
                  )}
                  <span className="relative z-10">{m.label}</span>
                </button>
              ))}
            </div>
          </div>

          <div className="h-2 w-full overflow-hidden rounded-full bg-[var(--bg-canvas)]">
            <div
              className="h-full rounded-full transition-all duration-300 ease-smooth"
              style={{
                width: `${
                  inputMode === "percent"
                    ? Math.min(100, validation.totalPercent)
                    : spendable > 0
                      ? Math.min(100, (totalExactAmount / spendable) * 100)
                      : 0
                }%`,
                backgroundColor: isFormValid
                  ? "var(--accent)"
                  : "var(--fin-expense)",
              }}
            />
          </div>
        </div>

        {/* Active Category Rows */}
        {rows.length === 0 ? (
          <p className="py-2 text-center text-xs text-[var(--fg-muted)]">
            Add or create a category below to split this account&apos;s spendable
            balance.
          </p>
        ) : (
          <div className="space-y-3">
            {rows.map((row) => {
              const cat = categories.find((c) => c.id === row.categoryId);
              if (!cat) return null;
              const previewAmt =
                previewSplit?.allocations[cat.id] ??
                Math.round((spendable * row.targetPercent) / 100);

              return (
                <div
                  key={cat.id}
                  className="rounded-[var(--radius-md)] border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-3 space-y-2"
                >
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-2 min-w-0">
                      <span
                        className="h-2.5 w-2.5 shrink-0 rounded-full"
                        style={{ backgroundColor: cat.color }}
                      />
                      <span className="truncate text-xs font-medium text-[var(--fg-primary)]">
                        {cat.name}
                      </span>
                    </div>

                    <div className="flex items-center gap-2">
                      {inputMode === "percent" ? (
                        <>
                          <span className="font-money text-[11px] text-[var(--fg-muted)]">
                            {formatMoney(previewAmt, currency)}
                          </span>
                          <div className="relative flex items-center">
                            <input
                              type="number"
                              min={0}
                              max={100}
                              step="any"
                              value={row.targetPercent}
                              onChange={(e) =>
                                handlePercentChange(cat.id, Number(e.target.value))
                              }
                              aria-label={`${cat.name} percentage`}
                              className="h-7 w-16 rounded-[var(--radius-sm)] bg-[var(--bg-subtle)] px-2 pr-5 text-right font-money text-xs text-[var(--fg-primary)] focus:outline-none focus:ring-2 focus:ring-[var(--accent)]/40"
                            />
                            <span className="pointer-events-none absolute right-1.5 text-[11px] text-[var(--fg-muted)]">
                              %
                            </span>
                          </div>
                        </>
                      ) : (
                        <>
                          <span className="font-money text-[11px] text-[var(--fg-muted)]">
                            {row.targetPercent}%
                          </span>
                          <div className="relative flex items-center">
                            <span className="pointer-events-none absolute left-2 text-[11px] text-[var(--fg-muted)] font-money">
                              {currencySymbol}
                            </span>
                            <input
                              type="text"
                              inputMode="decimal"
                              value={row.amountText}
                              onChange={(e) =>
                                handleExactAmountChange(cat.id, e.target.value)
                              }
                              onBlur={() =>
                                setRows((prev) =>
                                  prev.map((r) =>
                                    r.categoryId === cat.id
                                      ? {
                                          ...r,
                                          amountText: formatAmountInput(r.exactAmount),
                                        }
                                      : r,
                                  ),
                                )
                              }
                              aria-label={`${cat.name} exact amount`}
                              className="h-7 w-24 rounded-[var(--radius-sm)] bg-[var(--bg-subtle)] pl-6 pr-2 text-right font-money text-xs text-[var(--fg-primary)] focus:outline-none focus:ring-2 focus:ring-[var(--accent)]/40"
                            />
                          </div>
                        </>
                      )}

                      <button
                        type="button"
                        onClick={() => handleRemoveRow(cat.id)}
                        aria-label={`Remove ${cat.name}`}
                        className="rounded-full p-1 text-[var(--fg-muted)] hover:bg-[var(--bg-hover)] hover:text-[var(--fin-expense)] cursor-pointer"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  </div>

                  {inputMode === "percent" ? (
                    <input
                      type="range"
                      min={0}
                      max={100}
                      step={1}
                      value={row.targetPercent}
                      onChange={(e) =>
                        handlePercentChange(cat.id, Number(e.target.value))
                      }
                      style={{ accentColor: cat.color }}
                      className="h-1.5 w-full cursor-pointer"
                    />
                  ) : (
                    <input
                      type="range"
                      min={0}
                      max={fromCentavos(spendable)}
                      step={1}
                      value={Math.min(
                        fromCentavos(spendable),
                        fromCentavos(row.exactAmount),
                      )}
                      onChange={(e) =>
                        handleAmountSliderChange(cat.id, Number(e.target.value))
                      }
                      style={{ accentColor: cat.color }}
                      className="h-1.5 w-full cursor-pointer"
                    />
                  )}
                </div>
              );
            })}
          </div>
        )}

        {/* Quick-assign Existing Unassigned Categories */}
        {unassignedCategories.length > 0 && (
          <div className="space-y-1.5">
            <p className="text-[11px] font-medium text-[var(--fg-muted)]">
              Add existing category
            </p>
            <div className="flex flex-wrap gap-1.5">
              {unassignedCategories.map((cat) => (
                <button
                  key={cat.id}
                  type="button"
                  onClick={() => handleAddRow(cat.id)}
                  className="inline-flex items-center gap-1.5 rounded-full border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-2.5 py-1 text-xs font-medium text-[var(--fg-secondary)] hover:border-[var(--border-strong)] hover:text-[var(--fg-primary)] transition-colors cursor-pointer"
                >
                  <span
                    className="h-2 w-2 rounded-full"
                    style={{ backgroundColor: cat.color }}
                  />
                  <span>{cat.name}</span>
                  <Plus className="h-3 w-3 opacity-70" />
                </button>
              ))}
            </div>
          </div>
        )}

        {/* Inline Quick-Create Category */}
        <div className="rounded-[var(--radius-md)] border border-dashed border-[var(--border-strong)] p-3 space-y-2.5">
          <p className="text-[11px] font-medium text-[var(--fg-secondary)]">
            Create new category
          </p>
          <div className="flex items-center gap-2">
            <input
              type="text"
              placeholder="e.g. Bills, Food, Savings"
              value={newCatName}
              onChange={(e) => setNewCatName(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Enter") {
                  e.preventDefault();
                  handleQuickCreateCategory();
                }
              }}
              className="h-8 flex-1 rounded-[var(--radius-sm)] bg-[var(--input-bg)] px-3 text-xs text-[var(--fg-primary)] placeholder:text-[var(--fg-muted)] focus:outline-none focus:ring-2 focus:ring-[var(--accent)]/30"
            />
            <Button
              type="button"
              variant="secondary"
              size="sm"
              disabled={!newCatName.trim() || creatingCat}
              leftIcon={<Plus className="h-3.5 w-3.5" />}
              onClick={handleQuickCreateCategory}
            >
              Add
            </Button>
          </div>
          <div className="flex items-center gap-1.5">
            {CATEGORY_COLOR_SWATCHES.map((swatch) => (
              <button
                key={swatch}
                type="button"
                onClick={() => setNewCatColor(swatch)}
                style={{ backgroundColor: swatch }}
                className={`h-4 w-4 rounded-full transition-transform cursor-pointer ${
                  newCatColor === swatch
                    ? "scale-110 ring-2 ring-[var(--accent)] ring-offset-2 ring-offset-[var(--bg-surface)]"
                    : "opacity-75 hover:opacity-100"
                }`}
              />
            ))}
          </div>
        </div>

        {/* Smart Apply-to-Balances Toggle */}
        <label className="flex items-start gap-2.5 rounded-[var(--radius-md)] bg-[var(--bg-subtle)]/70 p-3 text-xs cursor-pointer">
          <input
            type="checkbox"
            checked={applyToBalances}
            onChange={(e) => {
              userToggledApplyRef.current = true;
              setApplyToBalances(e.target.checked);
            }}
            className="mt-0.5 h-4 w-4 rounded accent-[var(--accent)] cursor-pointer"
          />
          <span className="text-[var(--fg-secondary)] leading-relaxed">
            <strong className="font-medium text-[var(--fg-primary)]">
              Apply to current envelope balances
            </strong>
            <br />
            {isFirstSetup
              ? "Recommended on first setup to split your current spendable balance."
              : "Leave unchecked to keep existing envelope balances until you click Rebalance."}
          </span>
        </label>

        {error && <p className="text-xs text-[var(--fin-expense)]">{error}</p>}
      </form>
    </Modal>
  );
}
