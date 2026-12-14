import { useMemo, useState } from "react";
import { AnimatePresence, motion } from "motion/react";
import {
  ArrowDownLeft,
  ArrowLeftRight,
  ArrowUpRight,
  Check,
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
import { formatMoney } from "../lib/finance";
import { EASE_SMOOTH } from "../lib/motion";
import { Badge } from "./ui/Badge";
import { Button } from "./ui/Button";
import { Card } from "./ui/Card";
import { Modal } from "./ui/Modal";

interface TransactionsViewProps {
  transactions: Transaction[];
  accounts: Account[];
  categories: Category[];
  currency: string;
  onUpdateMeta: (
    id: string,
    input: { note: string; occurredAt: string },
  ) => Promise<void>;
  onDelete: (tx: Transaction) => Promise<void>;
}

export function TransactionsView({
  transactions,
  accounts,
  categories,
  currency,
  onUpdateMeta,
  onDelete,
}: TransactionsViewProps) {
  const [search, setSearch] = useState("");
  const [typeFilter, setTypeFilter] = useState<"all" | TransactionType>("all");
  const [accountFilter, setAccountFilter] = useState<string>("all");
  const [categoryFilter, setCategoryFilter] = useState<string>("all");

  const [editingId, setEditingId] = useState<string | null>(null);
  const [editNote, setEditNote] = useState("");
  const [editDate, setEditDate] = useState("");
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
    search,
    accountMap,
    categoryMap,
  ]);

  const summary = useMemo(() => {
    let inflow = 0;
    let outflow = 0;
    for (const tx of filtered) {
      if (tx.type === "income") inflow += tx.amount;
      else if (tx.type === "expense") outflow += tx.amount;
    }
    return { inflow, outflow, net: inflow - outflow };
  }, [filtered]);

  const startEdit = (tx: Transaction) => {
    setEditingId(tx.id);
    setEditNote(tx.note);
    setEditDate(tx.occurred_at.slice(0, 10));
  };

  const handleSaveEdit = async (id: string) => {
    setSavingEdit(true);
    try {
      await onUpdateMeta(id, { note: editNote, occurredAt: editDate });
      setEditingId(null);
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

  return (
    <div className="mx-auto max-w-[1120px] space-y-6 pb-10">
      {/* Header with filtered summary (sticky top bar handles Transfer / Income / Expense) */}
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
      <Card className="p-4">
        <div className="flex flex-wrap items-center gap-3">
          <div className="relative flex-1 min-w-[200px]">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-[var(--fg-muted)]" />
            <input
              type="text"
              placeholder="Search notes, accounts, categories..."
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              className="h-9 w-full rounded-[var(--radius-md)] bg-[var(--bg-subtle)] pl-9 pr-3 text-xs text-[var(--fg-primary)] placeholder:text-[var(--fg-muted)] focus:outline-none focus:ring-2 focus:ring-[var(--accent)]/35"
            />
          </div>

          <select
            value={typeFilter}
            onChange={(e) => setTypeFilter(e.target.value as "all" | TransactionType)}
            className={filterSelectClass}
          >
            <option value="all">All types</option>
            <option value="expense">Expenses</option>
            <option value="income">Income</option>
            <option value="transfer">Transfers</option>
          </select>

          <select
            value={accountFilter}
            onChange={(e) => setAccountFilter(e.target.value)}
            className={filterSelectClass}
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
            className={filterSelectClass}
          >
            <option value="all">All categories</option>
            {categories.map((cat) => (
              <option key={cat.id} value={cat.id}>
                {cat.name}
              </option>
            ))}
          </select>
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
        <Card padded={false} className="divide-y divide-[var(--border-subtle)] overflow-hidden">
          <AnimatePresence initial={false}>
            {filtered.map((tx) => {
              const fromAcc = accountMap.get(tx.account_id);
              const toAcc = tx.to_account_id
                ? accountMap.get(tx.to_account_id)
                : null;
              const cat = tx.category_id ? categoryMap.get(tx.category_id) : null;
              const isEditing = editingId === tx.id;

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

                  {isEditing ? (
                    <div className="flex flex-wrap items-center gap-2 flex-1">
                      <input
                        type="text"
                        value={editNote}
                        onChange={(e) => setEditNote(e.target.value)}
                        placeholder="Note"
                        className="h-8 min-w-[160px] flex-1 rounded-[var(--radius-sm)] bg-[var(--bg-subtle)] px-2.5 text-xs text-[var(--fg-primary)] focus:outline-none focus:ring-2 focus:ring-[var(--accent)]/35"
                      />
                      <input
                        type="date"
                        value={editDate}
                        onChange={(e) => setEditDate(e.target.value)}
                        className="h-8 rounded-[var(--radius-sm)] bg-[var(--bg-subtle)] px-2.5 text-xs text-[var(--fg-primary)] focus:outline-none focus:ring-2 focus:ring-[var(--accent)]/35"
                      />
                      <Button
                        size="sm"
                        variant="primary"
                        disabled={savingEdit}
                        leftIcon={<Check className="h-3.5 w-3.5" />}
                        onClick={() => handleSaveEdit(tx.id)}
                      >
                        Save
                      </Button>
                      <Button
                        size="sm"
                        variant="ghost"
                        onClick={() => setEditingId(null)}
                      >
                        <X className="h-3.5 w-3.5" />
                      </Button>
                    </div>
                  ) : (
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
                  )}
                </div>

                {!isEditing && (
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
                        title="Edit note & date"
                        aria-label="Edit note and date"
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
                )}
                </motion.div>
              );
            })}
          </AnimatePresence>
        </Card>
      )}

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
