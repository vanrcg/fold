import { useMemo, useState, type FormEvent } from "react";
import {
  CreditCard,
  Pencil,
  Plus,
  RefreshCw,
  SlidersHorizontal,
  Smartphone,
  Sparkles,
  Trash2,
  Wallet,
} from "lucide-react";
import type { Account, AccountAllocation, Category } from "../types/domain";
import { getErrorMessage } from "../lib/db";
import {
  formatMoney,
  getSpendableBalance,
  rebalanceEnvelopes,
} from "../lib/finance";
import { Badge } from "./ui/Badge";
import { Button } from "./ui/Button";
import { Card } from "./ui/Card";
import { EnvelopeBar } from "./ui/EnvelopeBar";
import { Input } from "./ui/Input";
import { Modal } from "./ui/Modal";
import { CATEGORY_COLOR_SWATCHES } from "./budgets/AllocationEditorModal";

interface BudgetsViewProps {
  accounts: Account[];
  categories: Category[];
  allocations: AccountAllocation[];
  currency: string;
  onCreateCategory: (name: string, color: string) => Promise<Category>;
  onUpdateCategory: (
    id: string,
    input: { name: string; color: string },
  ) => Promise<void>;
  onDeleteCategory: (id: string) => Promise<void>;
  onEditAllocations: (account: Account) => void;
  onRebalanceAccount: (account: Account) => void;
}

const STARTER_CATEGORIES: { name: string; color: string }[] = [
  { name: "Bills", color: "#5b7cfa" },
  { name: "Food", color: "#f97316" },
  { name: "Transport", color: "#14b8a6" },
  { name: "Savings", color: "#10b981" },
  { name: "Wants", color: "#a855f7" },
];

export function BudgetsView({
  accounts,
  categories,
  allocations,
  currency,
  onCreateCategory,
  onUpdateCategory,
  onDeleteCategory,
  onEditAllocations,
  onRebalanceAccount,
}: BudgetsViewProps) {
  const [name, setName] = useState("");
  const [color, setColor] = useState(CATEGORY_COLOR_SWATCHES[0]);
  const [creating, setCreating] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const [editingCat, setEditingCat] = useState<Category | null>(null);
  const [editCatName, setEditCatName] = useState("");
  const [editCatColor, setEditCatColor] = useState(CATEGORY_COLOR_SWATCHES[0]);
  const [editCatError, setEditCatError] = useState<string | null>(null);
  const [savingCat, setSavingCat] = useState(false);

  const [confirmDeleteCat, setConfirmDeleteCat] = useState<Category | null>(null);
  const [deletingCat, setDeletingCat] = useState(false);
  const [seedingStarters, setSeedingStarters] = useState(false);

  const handleSeedStarters = async () => {
    setError(null);
    setSeedingStarters(true);
    try {
      for (const starter of STARTER_CATEGORIES) {
        await onCreateCategory(starter.name, starter.color);
      }
    } catch (err) {
      setError(getErrorMessage(err, "Could not add starter categories."));
    } finally {
      setSeedingStarters(false);
    }
  };

  const handleConfirmDeleteCat = async () => {
    if (!confirmDeleteCat) return;
    setDeletingCat(true);
    try {
      await onDeleteCategory(confirmDeleteCat.id);
      setConfirmDeleteCat(null);
    } finally {
      setDeletingCat(false);
    }
  };

  const startEditCategory = (cat: Category) => {
    setEditingCat(cat);
    setEditCatName(cat.name);
    setEditCatColor(cat.color);
    setEditCatError(null);
  };

  const handleSaveCategoryEdit = async (e: FormEvent) => {
    e.preventDefault();
    if (!editingCat || !editCatName.trim()) return;
    setEditCatError(null);
    setSavingCat(true);
    try {
      await onUpdateCategory(editingCat.id, {
        name: editCatName.trim(),
        color: editCatColor,
      });
      setEditingCat(null);
    } catch (err) {
      setEditCatError(getErrorMessage(err, "Could not update category."));
    } finally {
      setSavingCat(false);
    }
  };

  const handleCreate = async (e: FormEvent) => {
    e.preventDefault();
    if (!name.trim()) return;
    setError(null);
    setCreating(true);
    try {
      await onCreateCategory(name.trim(), color);
      setName("");
      setColor(
        CATEGORY_COLOR_SWATCHES[
          (categories.length + 1) % CATEGORY_COLOR_SWATCHES.length
        ],
      );
    } catch (err) {
      setError(getErrorMessage(err, "Could not create category."));
    } finally {
      setCreating(false);
    }
  };

  const activeAccountIds = useMemo(
    () => new Set(accounts.map((a) => a.id)),
    [accounts],
  );

  const allocationsByAccount = useMemo(() => {
    const map = new Map<string, AccountAllocation[]>();
    for (const al of allocations) {
      const list = map.get(al.account_id);
      if (list) list.push(al);
      else map.set(al.account_id, [al]);
    }
    return map;
  }, [allocations]);

  const allocationsByCategory = useMemo(() => {
    const map = new Map<string, AccountAllocation[]>();
    for (const al of allocations) {
      if (!activeAccountIds.has(al.account_id)) continue;
      const list = map.get(al.category_id);
      if (list) list.push(al);
      else map.set(al.category_id, [al]);
    }
    return map;
  }, [allocations, activeAccountIds]);

  const categoryMap = useMemo(
    () => new Map(categories.map((c) => [c.id, c])),
    [categories],
  );

  return (
    <div className="mx-auto max-w-[1160px] space-y-8 pb-10">
      {/* Header */}
      <div>
        <h2 className="text-lg font-semibold tracking-tight text-[var(--fg-primary)]">
          Budgets & Categories
        </h2>
        <p className="text-xs text-[var(--fg-secondary)]">
          Create budget categories and allocate each account&apos;s spendable
          balance dynamically.
        </p>
      </div>

      {/* Categories Manager Bento */}
      <Card className="space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h3 className="text-sm font-semibold text-[var(--fg-primary)]">
              Categories
            </h3>
            <p className="text-xs text-[var(--fg-muted)]">
              Shared across all your cards, wallets, and e-wallets.
            </p>
          </div>
          <Badge tone="neutral">{categories.length} total</Badge>
        </div>

        {/* Inline Category Creator */}
        <form
          onSubmit={handleCreate}
          className="flex flex-wrap items-center gap-3 rounded-[var(--radius-md)] bg-[var(--bg-subtle)] p-3"
        >
          <input
            type="text"
            placeholder="New category name (e.g. Bills, Food, Savings)"
            value={name}
            onChange={(e) => setName(e.target.value)}
            className="h-9 min-w-[200px] flex-1 rounded-[var(--radius-sm)] bg-[var(--bg-surface)] px-3 text-xs text-[var(--fg-primary)] placeholder:text-[var(--fg-muted)] focus:outline-none focus:ring-2 focus:ring-[var(--accent)]/35"
          />

          <div className="flex items-center gap-1.5">
            {CATEGORY_COLOR_SWATCHES.map((swatch) => (
              <button
                key={swatch}
                type="button"
                onClick={() => setColor(swatch)}
                style={{ backgroundColor: swatch }}
                className={`h-5 w-5 rounded-full transition-transform cursor-pointer ${
                  color === swatch
                    ? "scale-110 ring-2 ring-[var(--accent)] ring-offset-2 ring-offset-[var(--bg-subtle)]"
                    : "opacity-75 hover:opacity-100"
                }`}
              />
            ))}
          </div>

          <Button
            type="submit"
            variant="primary"
            size="sm"
            disabled={!name.trim() || creating}
            leftIcon={<Plus className="h-3.5 w-3.5" />}
          >
            {creating ? "Adding..." : "Add category"}
          </Button>
        </form>

        {error && <p className="text-xs text-[var(--fin-expense)]">{error}</p>}

        {/* Category Pills Grid */}
        {categories.length === 0 ? (
          <div className="flex flex-col items-center justify-center gap-3 py-4 text-center">
            <p className="text-xs text-[var(--fg-muted)]">
              No categories yet. Add your own above or start with a preset pack.
            </p>
            <Button
              variant="secondary"
              size="sm"
              disabled={seedingStarters}
              leftIcon={<Sparkles className="h-3.5 w-3.5 text-[var(--accent)]" />}
              onClick={handleSeedStarters}
            >
              {seedingStarters
                ? "Adding starter categories..."
                : "Add starter categories (Bills, Food, Transport, Savings, Wants)"}
            </Button>
          </div>
        ) : (
          <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2 lg:grid-cols-3">
            {categories.map((cat) => {
              const catAllocs = allocationsByCategory.get(cat.id) ?? [];
              const totalAllocated = catAllocs.reduce(
                (sum, a) => sum + a.allocated_amount,
                0,
              );

              return (
                <div
                  key={cat.id}
                  className="flex items-center justify-between gap-3 rounded-[var(--radius-md)] border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-3.5 py-2.5"
                >
                  <div className="flex items-center gap-2.5 min-w-0">
                    <span
                      className="h-3 w-3 shrink-0 rounded-full"
                      style={{ backgroundColor: cat.color }}
                    />
                    <div className="min-w-0">
                      <p className="truncate text-xs font-medium text-[var(--fg-primary)]">
                        {cat.name}
                      </p>
                      <p className="font-money text-[11px] text-[var(--fg-muted)]">
                        {formatMoney(totalAllocated, currency)} · {catAllocs.length}{" "}
                        {catAllocs.length === 1 ? "account" : "accounts"}
                      </p>
                    </div>
                  </div>

                  <div className="flex items-center gap-1 shrink-0">
                    <button
                      type="button"
                      title={`Edit ${cat.name}`}
                      aria-label={`Edit ${cat.name}`}
                      onClick={() => startEditCategory(cat)}
                      className="rounded-full p-1.5 text-[var(--fg-muted)] hover:bg-[var(--bg-hover)] hover:text-[var(--fg-primary)] transition-colors cursor-pointer"
                    >
                      <Pencil className="h-3.5 w-3.5" />
                    </button>
                    <button
                      type="button"
                      title={`Delete ${cat.name}`}
                      aria-label={`Delete ${cat.name}`}
                      onClick={() => setConfirmDeleteCat(cat)}
                      className="rounded-full p-1.5 text-[var(--fg-muted)] hover:bg-[var(--bg-hover)] hover:text-[var(--fin-expense)] transition-colors cursor-pointer"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </Card>

      {/* Per-Account Allocations Overview */}
      <section className="space-y-4">
        <h3 className="text-sm font-semibold text-[var(--fg-primary)]">
          Account allocations
        </h3>

        {accounts.length === 0 ? (
          <Card className="p-8 text-center text-xs text-[var(--fg-muted)]">
            Add an account first to configure its budget allocations.
          </Card>
        ) : (
          <div className="grid grid-cols-1 gap-5 lg:grid-cols-2">
            {accounts.map((acc) => {
              const accAllocs = allocationsByAccount.get(acc.id) ?? [];
              const spendable = getSpendableBalance(
                acc.total_balance,
                acc.maintaining_balance,
              );
              const targetSplit = rebalanceEnvelopes(
                acc.total_balance,
                acc.maintaining_balance,
                accAllocs.map((a) => ({
                  categoryId: a.category_id,
                  targetPercent: a.target_percent,
                })),
              );
              const allocatedSum = accAllocs.reduce(
                (sum, a) => sum + a.allocated_amount,
                0,
              );
              const unallocated = spendable - allocatedSum;
              const Icon =
                acc.type === "card"
                  ? CreditCard
                  : acc.type === "wallet"
                    ? Wallet
                    : Smartphone;

              return (
                <Card key={acc.id} className="space-y-4">
                  <div className="flex items-start justify-between gap-3">
                    <div className="flex items-center gap-3 min-w-0">
                      <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-[var(--radius-md)] bg-[var(--bg-subtle)] text-[var(--fg-primary)]">
                        <Icon className="h-4 w-4" />
                      </div>
                      <div className="min-w-0">
                        <h4 className="truncate text-sm font-semibold text-[var(--fg-primary)]">
                          {acc.name}
                        </h4>
                        <p className="text-xs text-[var(--fg-muted)]">
                          Spendable{" "}
                          <span className="font-money text-[var(--fin-income)] font-medium">
                            {formatMoney(spendable, currency)}
                          </span>
                        </p>
                      </div>
                    </div>

                    <div className="flex items-center gap-1.5">
                      {accAllocs.length > 0 && (
                        <Button
                          variant="ghost"
                          size="sm"
                          leftIcon={<RefreshCw className="h-3.5 w-3.5" />}
                          onClick={() => onRebalanceAccount(acc)}
                        >
                          Rebalance
                        </Button>
                      )}
                      <Button
                        variant="secondary"
                        size="sm"
                        leftIcon={<SlidersHorizontal className="h-3.5 w-3.5" />}
                        onClick={() => onEditAllocations(acc)}
                      >
                        Allocate
                      </Button>
                    </div>
                  </div>

                  {accAllocs.length === 0 ? (
                    <p className="rounded-[var(--radius-md)] bg-[var(--bg-subtle)]/65 px-4 py-4 text-center text-xs text-[var(--fg-muted)]">
                      No categories assigned yet. Click Allocate to split{" "}
                      <span className="font-money">
                        {formatMoney(spendable, currency)}
                      </span>
                      .
                    </p>
                  ) : (
                    <div className="space-y-3.5">
                      {accAllocs.map((al) => {
                        const cat = categoryMap.get(al.category_id);
                        return (
                          <EnvelopeBar
                            key={al.id}
                            name={cat?.name ?? "Category"}
                            color={cat?.color ?? "#5b7cfa"}
                            targetPercent={al.target_percent}
                            allocatedAmount={al.allocated_amount}
                            targetAmount={targetSplit.allocations[al.category_id] ?? 0}
                            currency={currency}
                          />
                        );
                      })}
                      <div className="flex items-center justify-between border-t border-[var(--border-subtle)] pt-3 text-xs">
                        <span className="text-[var(--fg-muted)]">Unallocated</span>
                        <span className="font-money font-medium text-[var(--fg-secondary)]">
                          {formatMoney(unallocated, currency)}
                        </span>
                      </div>
                    </div>
                  )}
                </Card>
              );
            })}
          </div>
        )}
      </section>

      <Modal
        open={Boolean(editingCat)}
        onClose={() => setEditingCat(null)}
        title="Edit category"
        subtitle="Changes apply immediately across Overview, Budgets, Transactions, and Analytics."
        footer={
          <>
            <Button
              variant="secondary"
              size="sm"
              onClick={() => setEditingCat(null)}
            >
              Cancel
            </Button>
            <Button
              type="submit"
              form="edit-category-form"
              variant="primary"
              size="sm"
              disabled={!editCatName.trim() || savingCat}
            >
              {savingCat ? "Saving..." : "Save changes"}
            </Button>
          </>
        }
      >
        <form
          id="edit-category-form"
          onSubmit={handleSaveCategoryEdit}
          className="space-y-4"
        >
          <Input
            label="Category name"
            value={editCatName}
            onChange={(e) => setEditCatName(e.target.value)}
            required
          />
          <div className="space-y-2">
            <label className="text-xs font-medium text-[var(--fg-secondary)]">
              Color
            </label>
            <div className="flex flex-wrap items-center gap-2">
              {CATEGORY_COLOR_SWATCHES.map((swatch) => (
                <button
                  key={swatch}
                  type="button"
                  onClick={() => setEditCatColor(swatch)}
                  style={{ backgroundColor: swatch }}
                  className={`h-6 w-6 rounded-full transition-transform cursor-pointer ${
                    editCatColor === swatch
                      ? "scale-110 ring-2 ring-[var(--accent)] ring-offset-2 ring-offset-[var(--bg-surface)]"
                      : "opacity-75 hover:opacity-100"
                  }`}
                />
              ))}
            </div>
          </div>
          {editCatError && (
            <p className="text-xs text-[var(--fin-expense)]">{editCatError}</p>
          )}
        </form>
      </Modal>
      <Modal
        open={Boolean(confirmDeleteCat)}
        onClose={() => setConfirmDeleteCat(null)}
        title="Delete category?"
        subtitle="Existing transactions will be preserved as Unallocated."
        footer={
          <>
            <Button
              variant="secondary"
              size="sm"
              onClick={() => setConfirmDeleteCat(null)}
            >
              Cancel
            </Button>
            <Button
              variant="danger"
              size="sm"
              disabled={deletingCat}
              onClick={handleConfirmDeleteCat}
            >
              {deletingCat ? "Deleting..." : "Delete category"}
            </Button>
          </>
        }
      >
        {confirmDeleteCat && (
          <p className="text-xs leading-relaxed text-[var(--fg-secondary)]">
            Deleting{" "}
            <strong className="font-medium text-[var(--fg-primary)]">
              {confirmDeleteCat.name}
            </strong>{" "}
            will remove its budget envelope from{" "}
            <strong>
              {(allocationsByCategory.get(confirmDeleteCat.id) ?? []).length}
            </strong>{" "}
            active{" "}
            {(allocationsByCategory.get(confirmDeleteCat.id) ?? []).length === 1
              ? "account"
              : "accounts"}
            .
          </p>
        )}
      </Modal>
    </div>
  );
}
