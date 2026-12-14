import { useEffect, useMemo, useState, type FormEvent } from "react";
import { Plus, Trash2 } from "lucide-react";
import type { Account, AccountAllocation, Category } from "../../types/domain";
import {
  formatMoney,
  getSpendableBalance,
  rebalanceEnvelopes,
  validateAllocationPercents,
} from "../../lib/finance";
import type { AllocationDraft } from "../../lib/db";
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
  const [rows, setRows] = useState<{ categoryId: string; targetPercent: number }[]>([]);
  const [applyToBalances, setApplyToBalances] = useState(true);

  // Inline quick-create category state
  const [newCatName, setNewCatName] = useState("");
  const [newCatColor, setNewCatColor] = useState(CATEGORY_COLOR_SWATCHES[0]);
  const [creatingCat, setCreatingCat] = useState(false);

  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  const isFirstSetup = existingAllocations.length === 0 ||
    existingAllocations.every((a) => a.allocated_amount === 0);

  useEffect(() => {
    if (!open || !account) return;
    setRows(
      existingAllocations.map((a) => ({
        categoryId: a.category_id,
        targetPercent: a.target_percent,
      })),
    );
    setApplyToBalances(isFirstSetup);
    setNewCatName("");
    setNewCatColor(
      CATEGORY_COLOR_SWATCHES[categories.length % CATEGORY_COLOR_SWATCHES.length],
    );
    setError(null);
    setSaving(false);
  }, [open, account, existingAllocations, isFirstSetup, categories.length]);

  const validation = useMemo(() => validateAllocationPercents(rows), [rows]);

  const spendable = account
    ? getSpendableBalance(account.total_balance, account.maintaining_balance)
    : 0;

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

  const handleAddRow = (categoryId: string) => {
    const remaining = Math.max(0, Math.floor(validation.unallocatedPercent));
    const suggested = remaining > 0 ? Math.min(20, remaining) : 0;
    setRows((prev) => [...prev, { categoryId, targetPercent: suggested }]);
  };

  const handlePercentChange = (categoryId: string, nextVal: number) => {
    const clamped = Number.isFinite(nextVal)
      ? Math.max(0, Math.min(100, nextVal))
      : 0;
    setRows((prev) =>
      prev.map((r) =>
        r.categoryId === categoryId ? { ...r, targetPercent: clamped } : r,
      ),
    );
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
      const remaining = Math.max(0, Math.floor(validation.unallocatedPercent));
      const suggested = remaining > 0 ? Math.min(25, remaining) : 0;
      setRows((prev) => [
        ...prev,
        { categoryId: created.id, targetPercent: suggested },
      ]);
      setNewCatName("");
      setNewCatColor(
        CATEGORY_COLOR_SWATCHES[
          (categories.length + 1) % CATEGORY_COLOR_SWATCHES.length
        ],
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not create category.");
    } finally {
      setCreatingCat(false);
    }
  };

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (!account) return;
    if (!validation.valid) {
      setError(validation.error ?? "Total allocation cannot exceed 100%.");
      return;
    }
    setError(null);
    setSaving(true);
    try {
      await onSave(account, rows, applyToBalances);
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not save allocations.");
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
            disabled={saving || !validation.valid}
          >
            {saving ? "Saving..." : "Save allocations"}
          </Button>
        </>
      }
    >
      <form
        id="allocation-editor-form"
        onSubmit={handleSubmit}
        className="space-y-4 max-h-[68vh] overflow-y-auto pr-1"
      >
        {/* Total Allocation Meter */}
        <div className="rounded-[var(--radius-md)] bg-[var(--bg-subtle)] p-3.5 space-y-2">
          <div className="flex items-center justify-between text-xs">
            <span className="font-medium text-[var(--fg-secondary)]">
              Allocated target
            </span>
            <div className="flex items-center gap-2 font-money">
              <span
                className={`font-semibold ${
                  validation.valid
                    ? "text-[var(--fg-primary)]"
                    : "text-[var(--fin-expense)]"
                }`}
              >
                {validation.totalPercent}%
              </span>
              <Badge tone={validation.valid ? "neutral" : "expense"}>
                {validation.valid
                  ? `${validation.unallocatedPercent}% unallocated`
                  : "Over 100%"}
              </Badge>
            </div>
          </div>

          <div className="h-2 w-full overflow-hidden rounded-full bg-[var(--bg-canvas)]">
            <div
              className="h-full rounded-full transition-all duration-300 ease-smooth"
              style={{
                width: `${Math.min(100, validation.totalPercent)}%`,
                backgroundColor: validation.valid
                  ? "var(--accent)"
                  : "var(--fin-expense)",
              }}
            />
          </div>
        </div>

        {/* Active Category Sliders */}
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
              const previewAmt = previewSplit?.allocations[cat.id] ?? 0;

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
                      <span className="font-money text-[11px] text-[var(--fg-muted)]">
                        {formatMoney(previewAmt, currency)}
                      </span>
                      <div className="relative flex items-center">
                        <input
                          type="number"
                          min={0}
                          max={100}
                          step={1}
                          value={row.targetPercent}
                          onChange={(e) =>
                            handlePercentChange(cat.id, Number(e.target.value))
                          }
                          aria-label={`${cat.name} percentage`}
                          className="h-7 w-14 rounded-[var(--radius-sm)] bg-[var(--bg-subtle)] px-2 pr-5 text-right font-money text-xs text-[var(--fg-primary)] focus:outline-none focus:ring-2 focus:ring-[var(--accent)]/40"
                        />
                        <span className="pointer-events-none absolute right-1.5 text-[11px] text-[var(--fg-muted)]">
                          %
                        </span>
                      </div>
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
            onChange={(e) => setApplyToBalances(e.target.checked)}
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
