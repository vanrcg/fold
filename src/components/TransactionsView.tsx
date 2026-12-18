import { useEffect, useMemo, useState, type FormEvent } from "react";
import { AnimatePresence, motion } from "motion/react";
import {
  ArrowDownLeft,
  ArrowLeftRight,
  ArrowUpRight,
  Pencil,
  Search,
  Trash2,
  X,
} from "lucide-react";
import type {
  Account,
  Category,
  Transaction,
  TransactionType,
} from "../types/domain";
import {
  getErrorMessage,
  type AllocationRouteMode,
  type UpdateTransactionInput,
} from "../lib/db";
import {
  formatMoney,
  fromCentavos,
  getCurrencySymbol,
  toCentavos,
} from "../lib/finance";
import { EASE_SMOOTH } from "../lib/motion";
import { Badge } from "./ui/Badge";
import { Button } from "./ui/Button";
import { Card } from "./ui/Card";
import { Input } from "./ui/Input";
import { Modal } from "./ui/Modal";

const PAGE_SIZE = 50;

interface TransactionsViewProps {
  transactions: Transaction[];
  accounts: Account[];
  categories: Category[];
  currency: string;
  onUpdateTransaction: (
    original: Transaction,
    input: UpdateTransactionInput,
  ) => Promise<void>;
  onDelete: (tx: Transaction) => Promise<void>;
}

export function TransactionsView({
  transactions,
  accounts,
  categories,
  currency,
  onUpdateTransaction,
  onDelete,
}: TransactionsViewProps) {
  const [search, setSearch] = useState("");
  const [typeFilter, setTypeFilter] = useState<"all" | TransactionType>("all");
  const [accountFilter, setAccountFilter] = useState<string>("all");
  const [categoryFilter, setCategoryFilter] = useState<string>("all");
  const [fromDate, setFromDate] = useState("");
  const [toDate, setToDate] = useState("");
  const [visibleCount, setVisibleCount] = useState(PAGE_SIZE);

  // Full edit modal state
  const [editingTx, setEditingTx] = useState<Transaction | null>(null);
  const [editAmount, setEditAmount] = useState("");
  const [editDate, setEditDate] = useState("");
  const [editAccountId, setEditAccountId] = useState("");
  const [editToAccountId, setEditToAccountId] = useState("");
  const [editCategoryId, setEditCategoryId] = useState("");
  const [editRouteMode, setEditRouteMode] = useState<AllocationRouteMode>("auto");
  const [editToCategoryId, setEditToCategoryId] = useState("");
  const [editNote, setEditNote] = useState("");
  const [editError, setEditError] = useState<string | null>(null);
  const [savingEdit, setSavingEdit] = useState(false);

  const [confirmDelete, setConfirmDelete] = useState<Transaction | null>(null);
  const [deleting, setDeleting] = useState(false);

  const accountMap = useMemo(
    () => new Map(accounts.map((a) => [a.id, a])),
    [accounts],
  );
  const categoryMap = useMemo(
    () => new Map(categories.map((c) => [c.id, c])),
    [categories],
  );

  const hasActiveFilters =
    Boolean(search.trim()) ||
    typeFilter !== "all" ||
    accountFilter !== "all" ||
    categoryFilter !== "all" ||
    Boolean(fromDate) ||
    Boolean(toDate);

  useEffect(() => {
    setVisibleCount(PAGE_SIZE);
  }, [search, typeFilter, accountFilter, categoryFilter, fromDate, toDate]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return transactions.filter((tx) => {
      if (typeFilter !== "all" && tx.type !== typeFilter) return false;
      if (
        accountFilter !== "all" &&
        tx.account_id !== accountFilter &&
        tx.to_account_id !== accountFilter
      ) {
        return false;
      }
      if (
        categoryFilter !== "all" &&
        tx.category_id !== categoryFilter &&
        tx.to_category_id !== categoryFilter
      ) {
        return false;
      }
      const txDay = tx.occurred_at.slice(0, 10);
      if (fromDate && txDay < fromDate) return false;
      if (toDate && txDay > toDate) return false;
      if (q) {
        const fromAcc = accountMap.get(tx.account_id)?.name.toLowerCase() ?? "";
        const toAcc = tx.to_account_id
          ? (accountMap.get(tx.to_account_id)?.name.toLowerCase() ?? "")
          : "";
        const cat = tx.category_id
          ? (categoryMap.get(tx.category_id)?.name.toLowerCase() ?? "")
          : "";
        const match =
          tx.note.toLowerCase().includes(q) ||
          fromAcc.includes(q) ||
          toAcc.includes(q) ||
          cat.includes(q);
        if (!match) return false;
      }
      return true;
    });
  }, [
    transactions,
    typeFilter,
    accountFilter,
    categoryFilter,
    fromDate,
    toDate,
    search,
    accountMap,
    categoryMap,
  ]);

  const visibleRows = useMemo(
    () => filtered.slice(0, visibleCount),
    [filtered, visibleCount],
  );
  const remainingCount = Math.max(0, filtered.length - visibleRows.length);

  const summary = useMemo(() => {
    let inflow = 0;
    let outflow = 0;
    for (const tx of filtered) {
      if (tx.type === "income") inflow += tx.amount;
      else if (tx.type === "expense") outflow += tx.amount;
    }
    return { inflow, outflow, net: inflow - outflow };
  }, [filtered]);

  const clearFilters = () => {
    setSearch("");
    setTypeFilter("all");
    setAccountFilter("all");
    setCategoryFilter("all");
    setFromDate("");
    setToDate("");
  };

  const startEdit = (tx: Transaction) => {
    setEditingTx(tx);
    setEditAmount(fromCentavos(tx.amount).toFixed(2));
    setEditDate(tx.occurred_at.slice(0, 10));
    setEditAccountId(tx.account_id);
    setEditToAccountId(tx.to_account_id ?? "");
    setEditCategoryId(tx.category_id ?? "");
    setEditToCategoryId(tx.to_category_id ?? "");
    setEditNote(tx.note);
    setEditError(null);

    if (tx.type === "income") {
      if (tx.category_id) {
        setEditRouteMode("single");
      } else if (tx.split_json && tx.split_json !== "{}") {
        setEditRouteMode("auto");
      } else {
        setEditRouteMode("unallocated");
      }
    } else if (tx.type === "transfer") {
      if (tx.to_category_id) {
        setEditRouteMode("single");
      } else if (tx.split_json && tx.split_json !== "{}") {
        setEditRouteMode("auto");
      } else {
        setEditRouteMode("unallocated");
      }
    } else {
      setEditRouteMode("auto");
    }
  };

  const handleSaveEdit = async (e: FormEvent) => {
    e.preventDefault();
    if (!editingTx) return;
    const amtNum = Number(editAmount.replace(/,/g, "").trim());
    if (!Number.isFinite(amtNum) || amtNum <= 0) {
      setEditError("Enter a valid amount greater than zero.");
      return;
    }
    if (!editAccountId) {
      setEditError("Select an account.");
      return;
    }
    if (editingTx.type === "transfer") {
      if (!editToAccountId) {
        setEditError("Select a destination account.");
        return;
      }
      if (editAccountId === editToAccountId) {
        setEditError("Source and destination accounts must be different.");
        return;
      }
    }
    if (
      editingTx.type === "income" &&
      editRouteMode === "single" &&
      !editCategoryId
    ) {
      setEditError("Select a target category for single-envelope routing.");
      return;
    }
    if (
      editingTx.type === "transfer" &&
      editRouteMode === "single" &&
      !editToCategoryId
    ) {
      setEditError("Select a destination category for single-envelope routing.");
      return;
    }

    setEditError(null);
    setSavingEdit(true);
    try {
      await onUpdateTransaction(editingTx, {
        accountId: editAccountId,
        toAccountId: editingTx.type === "transfer" ? editToAccountId : null,
        categoryId:
          editingTx.type === "income"
            ? editRouteMode === "single"
              ? editCategoryId
              : null
            : editCategoryId || null,
        routeMode: editingTx.type === "expense" ? undefined : editRouteMode,
        toCategoryId:
          editingTx.type === "transfer" && editRouteMode === "single"
            ? editToCategoryId
            : null,
        amount: toCentavos(amtNum),
        note: editNote,
        occurredAt: editDate,
      });
      setEditingTx(null);
    } catch (err) {
      setEditError(getErrorMessage(err, "Could not update transaction."));
    } finally {
      setSavingEdit(false);
    }
  };

  const handleConfirmDelete = async () => {
    if (!confirmDelete) return;
    setDeleting(true);
    try {
      await onDelete(confirmDelete);
      setConfirmDelete(null);
    } finally {
      setDeleting(false);
    }
  };

  const filterSelectClass =
    "h-9 rounded-[var(--radius-md)] bg-[var(--bg-subtle)] px-3 text-xs text-[var(--fg-primary)] focus:outline-none focus:ring-2 focus:ring-[var(--accent)]/35";

  const modalSelectClass =
    "h-10 w-full rounded-[var(--radius-md)] bg-[var(--input-bg)] border border-transparent px-3 text-sm text-[var(--fg-primary)] focus:outline-none focus:bg-[var(--bg-surface)] focus:border-[var(--input-focus)] focus:shadow-[var(--shadow-focus)]";

  return (
    <div className="mx-auto max-w-[1120px] space-y-6 pb-10">
      {/* Header with filtered summary */}
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h2 className="text-lg font-semibold tracking-tight text-[var(--fg-primary)]">
            Transactions
          </h2>
          <p className="text-xs text-[var(--fg-secondary)]">
            Every expense, income split, and transfer across your accounts.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-3 text-xs">
          <Badge tone="neutral">
            {filtered.length} {filtered.length === 1 ? "entry" : "entries"}
          </Badge>
          {filtered.length > 0 && (
            <span className="font-money text-[var(--fg-secondary)]">
              Net{" "}
              <strong
                className={`font-semibold ${
                  summary.net > 0
                    ? "text-[var(--fin-income)]"
                    : summary.net < 0
                      ? "text-[var(--fin-expense)]"
                      : "text-[var(--fg-primary)]"
                }`}
              >
                {summary.net > 0 ? "+" : ""}
                {formatMoney(summary.net, currency)}
              </strong>
            </span>
          )}
        </div>
      </div>

      {/* Filter Bar */}
      <Card className="p-3.5 md:p-4 space-y-2.5 md:space-y-3">
        <div className="relative w-full">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-[var(--fg-muted)]" />
          <input
            type="text"
            placeholder="Search notes, accounts, categories..."
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            className="h-9 w-full rounded-[var(--radius-md)] bg-[var(--bg-subtle)] pl-9 pr-3 text-xs text-[var(--fg-primary)] placeholder:text-[var(--fg-muted)] focus:outline-none focus:ring-2 focus:ring-[var(--accent)]/35"
          />
        </div>

        <div className="flex items-center gap-2 overflow-x-auto no-scrollbar pb-0.5 md:flex-wrap md:overflow-visible md:gap-3">
          <select
            value={typeFilter}
            onChange={(e) => setTypeFilter(e.target.value as "all" | TransactionType)}
            className={`${filterSelectClass} shrink-0`}
          >
            <option value="all">All types</option>
            <option value="expense">Expenses</option>
            <option value="income">Income</option>
            <option value="transfer">Transfers</option>
          </select>

          <select
            value={accountFilter}
            onChange={(e) => setAccountFilter(e.target.value)}
            className={`${filterSelectClass} shrink-0`}
          >
            <option value="all">All accounts</option>
            {accounts.map((acc) => (
              <option key={acc.id} value={acc.id}>
                {acc.name}
              </option>
            ))}
          </select>

          <select
            value={categoryFilter}
            onChange={(e) => setCategoryFilter(e.target.value)}
            className={`${filterSelectClass} shrink-0`}
          >
            <option value="all">All categories</option>
            {categories.map((cat) => (
              <option key={cat.id} value={cat.id}>
                {cat.name}
              </option>
            ))}
          </select>

          <label className="flex shrink-0 items-center gap-1.5 text-xs text-[var(--fg-muted)]">
            <span>From</span>
            <input
              type="date"
              value={fromDate}
              onChange={(e) => setFromDate(e.target.value)}
              aria-label="Filter from date"
              className={filterSelectClass}
            />
          </label>
          <label className="flex shrink-0 items-center gap-1.5 text-xs text-[var(--fg-muted)]">
            <span>To</span>
            <input
              type="date"
              value={toDate}
              onChange={(e) => setToDate(e.target.value)}
              aria-label="Filter to date"
              className={filterSelectClass}
            />
          </label>
          {hasActiveFilters && (
            <Button
              size="sm"
              variant="ghost"
              className="shrink-0"
              leftIcon={<X className="h-3.5 w-3.5" />}
              onClick={clearFilters}
            >
              Clear
            </Button>
          )}
        </div>
      </Card>

      {/* Ledger List */}
      {filtered.length === 0 ? (
        <Card className="p-10 text-center space-y-2">
          <p className="text-sm font-medium text-[var(--fg-primary)]">
            {transactions.length === 0
              ? "No transactions recorded yet"
              : "No matching transactions"}
          </p>
          <p className="text-xs text-[var(--fg-muted)]">
            {transactions.length === 0
              ? "Use the quick actions above to record an expense, deposit, or transfer."
              : "Try clearing one of your filters."}
          </p>
        </Card>
      ) : (
        <div className="space-y-3">
          <Card
            padded={false}
            className="divide-y divide-[var(--border-subtle)] overflow-hidden"
          >
            <AnimatePresence initial={false}>
              {visibleRows.map((tx) => {
                const fromAcc = accountMap.get(tx.account_id);
                const toAcc = tx.to_account_id
                  ? accountMap.get(tx.to_account_id)
                  : null;
                const cat = tx.category_id ? categoryMap.get(tx.category_id) : null;

                const iconBg =
                  tx.type === "income"
                    ? "bg-[var(--fin-income-bg)] text-[var(--fin-income)]"
                    : tx.type === "expense"
                      ? "bg-[var(--fin-expense-bg)] text-[var(--fin-expense)]"
                      : "bg-[var(--fin-transfer-bg)] text-[var(--fin-transfer)]";

                const Icon =
                  tx.type === "income"
                    ? ArrowDownLeft
                    : tx.type === "expense"
                      ? ArrowUpRight
                      : ArrowLeftRight;

                return (
                  <motion.div
                    key={tx.id}
                    layout
                    initial={{ opacity: 0, y: 6 }}
                    animate={{ opacity: 1, y: 0 }}
                    exit={{ opacity: 0, height: 0, paddingTop: 0, paddingBottom: 0 }}
                    transition={{ duration: 0.22, ease: EASE_SMOOTH }}
                    className="flex flex-wrap items-center justify-between gap-4 px-5 py-3.5 transition-colors hover:bg-[var(--bg-hover)]"
                  >
                    <div className="flex items-center gap-3.5 min-w-0 flex-1">
                      <div
                        className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-[var(--radius-md)] ${iconBg}`}
                      >
                        <Icon className="h-4 w-4" />
                      </div>

                      <div className="min-w-0">
                        <div className="flex flex-wrap items-center gap-2">
                          <p className="truncate text-sm font-medium text-[var(--fg-primary)]">
                            {tx.note ||
                              (tx.type === "transfer"
                                ? `${fromAcc?.name ?? "Account"} → ${toAcc?.name ?? "Account"}`
                                : tx.type === "income"
                                  ? "Income deposit"
                                  : "Expense")}
                          </p>
                          {cat ? (
                            <Badge tone="neutral">
                              <span
                                className="h-1.5 w-1.5 rounded-full"
                                style={{ backgroundColor: cat.color }}
                              />
                              {cat.name}
                            </Badge>
                          ) : tx.type === "income" ? (
                            <Badge tone="income">Auto-split</Badge>
                          ) : (
                            <Badge tone="neutral">Unallocated</Badge>
                          )}
                        </div>
                        <p className="mt-0.5 text-xs text-[var(--fg-muted)]">
                          {tx.type === "transfer"
                            ? `${fromAcc?.name ?? "Account"} → ${toAcc?.name ?? "Account"}`
                            : (fromAcc?.name ?? "Account")}{" "}
                          · {tx.occurred_at.slice(0, 10)}
                        </p>
                      </div>
                    </div>

                    <div className="flex items-center gap-3 shrink-0">
                      <span
                        className={`font-money text-sm font-semibold ${
                          tx.type === "income"
                            ? "text-[var(--fin-income)]"
                            : tx.type === "expense"
                              ? "text-[var(--fg-primary)]"
                              : "text-[var(--fin-transfer)]"
                        }`}
                      >
                        {tx.type === "income" ? "+" : tx.type === "expense" ? "-" : ""}
                        {formatMoney(tx.amount, currency)}
                      </span>

                      <div className="flex items-center gap-1">
                        <button
                          type="button"
                          title="Edit transaction"
                          aria-label="Edit transaction"
                          onClick={() => startEdit(tx)}
                          className="rounded-full p-1.5 text-[var(--fg-muted)] hover:bg-[var(--bg-subtle)] hover:text-[var(--fg-primary)] transition-colors cursor-pointer"
                        >
                          <Pencil className="h-3.5 w-3.5" />
                        </button>
                        <button
                          type="button"
                          title="Delete & roll back"
                          aria-label="Delete transaction"
                          onClick={() => setConfirmDelete(tx)}
                          className="rounded-full p-1.5 text-[var(--fg-muted)] hover:bg-[var(--bg-subtle)] hover:text-[var(--fin-expense)] transition-colors cursor-pointer"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    </div>
                  </motion.div>
                );
              })}
            </AnimatePresence>
          </Card>

          {remainingCount > 0 && (
            <div className="flex justify-center pt-1">
              <Button
                variant="secondary"
                size="sm"
                onClick={() => setVisibleCount((c) => c + PAGE_SIZE)}
              >
                Show more ({remainingCount} remaining)
              </Button>
            </div>
          )}
        </div>
      )}

      {/* Full Transaction Edit Modal */}
      <Modal
        open={Boolean(editingTx)}
        onClose={() => setEditingTx(null)}
        title={
          editingTx
            ? `Edit ${editingTx.type}`
            : "Edit transaction"
        }
        subtitle="Previous balances and envelopes roll back atomically before applying your changes."
        footer={
          <>
            <Button
              variant="secondary"
              size="sm"
              onClick={() => setEditingTx(null)}
            >
              Cancel
            </Button>
            <Button
              type="submit"
              form="edit-tx-form"
              variant="primary"
              size="sm"
              disabled={savingEdit}
            >
              {savingEdit ? "Saving..." : "Save changes"}
            </Button>
          </>
        }
      >
        {editingTx && (
          <form id="edit-tx-form" onSubmit={handleSaveEdit} className="space-y-4">
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <Input
                label="Amount"
                prefixText={getCurrencySymbol(currency)}
                mono
                inputMode="decimal"
                value={editAmount}
                onChange={(e) => setEditAmount(e.target.value)}
                required
              />
              <Input
                label="Date"
                type="date"
                value={editDate}
                onChange={(e) => setEditDate(e.target.value)}
                required
              />
            </div>

            <div className="space-y-1.5">
              <label className="text-xs font-medium text-[var(--fg-secondary)]">
                {editingTx.type === "transfer" ? "From account" : "Account"}
              </label>
              <select
                value={editAccountId}
                onChange={(e) => setEditAccountId(e.target.value)}
                className={modalSelectClass}
              >
                {accounts.map((acc) => (
                  <option key={acc.id} value={acc.id}>
                    {acc.name}
                  </option>
                ))}
              </select>
            </div>

            {editingTx.type === "transfer" && (
              <div className="space-y-1.5">
                <label className="text-xs font-medium text-[var(--fg-secondary)]">
                  To account
                </label>
                <select
                  value={editToAccountId}
                  onChange={(e) => setEditToAccountId(e.target.value)}
                  className={modalSelectClass}
                >
                  <option value="">Select destination</option>
                  {accounts.map((acc) => (
                    <option key={acc.id} value={acc.id}>
                      {acc.name}
                    </option>
                  ))}
                </select>
              </div>
            )}

            {(editingTx.type === "expense" || editingTx.type === "transfer") && (
              <div className="space-y-1.5">
                <label className="text-xs font-medium text-[var(--fg-secondary)]">
                  {editingTx.type === "transfer"
                    ? "Source envelope"
                    : "Category envelope"}
                </label>
                <select
                  value={editCategoryId}
                  onChange={(e) => setEditCategoryId(e.target.value)}
                  className={modalSelectClass}
                >
                  <option value="">Unallocated</option>
                  {categories.map((cat) => (
                    <option key={cat.id} value={cat.id}>
                      {cat.name}
                    </option>
                  ))}
                </select>
              </div>
            )}

            {(editingTx.type === "income" || editingTx.type === "transfer") && (
              <div className="space-y-2">
                <label className="text-xs font-medium text-[var(--fg-secondary)]">
                  {editingTx.type === "transfer"
                    ? "Destination allocation"
                    : "Allocation routing"}
                </label>
                <select
                  value={editRouteMode}
                  onChange={(e) =>
                    setEditRouteMode(e.target.value as AllocationRouteMode)
                  }
                  className={modalSelectClass}
                >
                  <option value="auto">Auto-split by target %</option>
                  <option value="single">Single category envelope</option>
                  <option value="unallocated">Keep unallocated</option>
                </select>

                {editRouteMode === "single" && (
                  <select
                    value={
                      editingTx.type === "income"
                        ? editCategoryId
                        : editToCategoryId
                    }
                    onChange={(e) =>
                      editingTx.type === "income"
                        ? setEditCategoryId(e.target.value)
                        : setEditToCategoryId(e.target.value)
                    }
                    className={modalSelectClass}
                  >
                    <option value="">Select category</option>
                    {categories.map((cat) => (
                      <option key={cat.id} value={cat.id}>
                        {cat.name}
                      </option>
                    ))}
                  </select>
                )}
              </div>
            )}

            <Input
              label="Note"
              placeholder="Optional description"
              value={editNote}
              onChange={(e) => setEditNote(e.target.value)}
            />

            {editError && (
              <p className="text-xs text-[var(--fin-expense)]">{editError}</p>
            )}
          </form>
        )}
      </Modal>

      {/* Delete & Rollback Confirmation Modal */}
      <Modal
        open={Boolean(confirmDelete)}
        onClose={() => setConfirmDelete(null)}
        title="Delete transaction?"
        subtitle="Account balance and affected category envelopes will be rolled back automatically."
        footer={
          <>
            <Button
              variant="secondary"
              size="sm"
              onClick={() => setConfirmDelete(null)}
            >
              Cancel
            </Button>
            <Button
              variant="danger"
              size="sm"
              disabled={deleting}
              onClick={handleConfirmDelete}
            >
              {deleting ? "Rolling back..." : "Delete & roll back"}
            </Button>
          </>
        }
      >
        {confirmDelete && (
          <p className="text-xs leading-relaxed text-[var(--fg-secondary)]">
            Removing{" "}
            <strong className="font-medium text-[var(--fg-primary)]">
              {confirmDelete.note || confirmDelete.type}
            </strong>{" "}
            for{" "}
            <span className="font-money font-semibold text-[var(--fg-primary)]">
              {formatMoney(confirmDelete.amount, currency)}
            </span>{" "}
            will restore the exact pre-transaction balances.
          </p>
        )}
      </Modal>
    </div>
  );
}
