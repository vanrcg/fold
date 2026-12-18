import { useEffect, useMemo, useRef, useState, type FormEvent } from "react";
import { motion } from "motion/react";
import { AlertTriangle, ArrowDown, CheckCircle2, Sparkles } from "lucide-react";
import { SPRING_CRISP } from "../../lib/motion";
import { getTodayIsoDate } from "../../lib/export";
import type {
  Account,
  AccountAllocation,
  Category,
  TransactionType,
} from "../../types/domain";
import {
  checkMaintainingBalance,
  formatMoney,
  getAllocatableInflow,
  getCurrencySymbol,
  getSpendableBalance,
  splitAmountByTargets,
  toCentavos,
} from "../../lib/finance";
import {
  getErrorMessage,
  type AllocationRouteMode,
  type RecordExpenseInput,
  type RecordIncomeInput,
  type RecordTransferInput,
} from "../../lib/db";
import { Button } from "../ui/Button";
import { Input } from "../ui/Input";
import { Modal } from "../ui/Modal";

interface TransactionModalProps {
  open: boolean;
  onClose: () => void;
  initialMode: TransactionType;
  initialAccountId?: string | null;
  initialCategoryId?: string | null;
  accounts: Account[];
  categories: Category[];
  allocations: AccountAllocation[];
  currency: string;
  onRecordExpense: (input: RecordExpenseInput) => Promise<void>;
  onRecordIncome: (input: RecordIncomeInput) => Promise<void>;
  onRecordTransfer: (input: RecordTransferInput) => Promise<void>;
}

const LAST_TX_PREFS_KEY = "fold:tx:last-prefs:v1";

interface ModeTxPref {
  accountId?: string;
  toAccountId?: string;
  categoryId?: string;
  routeMode?: AllocationRouteMode;
  toCategoryId?: string;
}

type LastTxPrefs = Partial<Record<TransactionType, ModeTxPref>>;

function loadLastTxPrefs(): LastTxPrefs {
  try {
    const raw = localStorage.getItem(LAST_TX_PREFS_KEY);
    return raw ? (JSON.parse(raw) as LastTxPrefs) : {};
  } catch {
    return {};
  }
}

function saveLastTxPref(mode: TransactionType, pref: ModeTxPref): void {
  try {
    const all = loadLastTxPrefs();
    all[mode] = pref;
    localStorage.setItem(LAST_TX_PREFS_KEY, JSON.stringify(all));
  } catch {
    // ignore storage errors
  }
}

function parseAmount(raw: string): number {
  const cleaned = raw.replace(/,/g, "").trim();
  if (!cleaned) return 0;
  const num = Number(cleaned);
  return Number.isFinite(num) ? num : Number.NaN;
}

export function TransactionModal({
  open,
  onClose,
  initialMode,
  initialAccountId,
  initialCategoryId,
  accounts,
  categories,
  allocations,
  currency,
  onRecordExpense,
  onRecordIncome,
  onRecordTransfer,
}: TransactionModalProps) {
  const amountRef = useRef<HTMLInputElement | null>(null);
  const keepOpenAfterSaveRef = useRef(false);

  const [mode, setMode] = useState<TransactionType>(initialMode);
  const [accountId, setAccountId] = useState<string>("");
  const [toAccountId, setToAccountId] = useState<string>("");
  const [categoryId, setCategoryId] = useState<string>(""); // "" = Unallocated
  const [routeMode, setRouteMode] = useState<AllocationRouteMode>("auto");
  const [toCategoryId, setToCategoryId] = useState<string>("");
  const [amountInput, setAmountInput] = useState<string>("");
  const [dateInput, setDateInput] = useState<string>(getTodayIsoDate());
  const [note, setNote] = useState<string>("");
  const [overrideMaintaining, setOverrideMaintaining] = useState<boolean>(false);
  const [error, setError] = useState<string | null>(null);
  const [batchNotice, setBatchNotice] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState<boolean>(false);

  const applyDefaultsForMode = (
    targetMode: TransactionType,
    presetAccId?: string | null,
    presetCatId?: string | null,
  ) => {
    const pref = loadLastTxPrefs()[targetMode];
    const hasPresetAcc =
      Boolean(presetAccId) && accounts.some((a) => a.id === presetAccId);
    const hasPrefAcc =
      Boolean(pref?.accountId) && accounts.some((a) => a.id === pref?.accountId);
    const first = hasPresetAcc
      ? (presetAccId as string)
      : hasPrefAcc
        ? (pref!.accountId as string)
        : (accounts[0]?.id ?? "");

    const hasPrefToAcc =
      Boolean(pref?.toAccountId) &&
      pref?.toAccountId !== first &&
      accounts.some((a) => a.id === pref?.toAccountId);
    const second = hasPrefToAcc
      ? (pref!.toAccountId as string)
      : (accounts.find((a) => a.id !== first)?.id ?? accounts[1]?.id ?? "");

    const validCat = (id?: string | null) =>
      id && categories.some((c) => c.id === id) ? id : "";

    setAccountId(first);
    setToAccountId(second);
    setCategoryId(
      presetCatId !== undefined && presetCatId !== null
        ? validCat(presetCatId)
        : validCat(pref?.categoryId),
    );
    setRouteMode(pref?.routeMode ?? "auto");
    setToCategoryId(validCat(pref?.toCategoryId));
  };

  useEffect(() => {
    if (!open) return;
    setMode(initialMode);
    applyDefaultsForMode(initialMode, initialAccountId, initialCategoryId);
    setAmountInput("");
    setDateInput(getTodayIsoDate());
    setNote("");
    setOverrideMaintaining(false);
    setError(null);
    setBatchNotice(null);
    setSubmitting(false);
    const focusTimer = window.setTimeout(() => amountRef.current?.focus(), 60);
    return () => window.clearTimeout(focusTimer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, initialMode, initialAccountId, initialCategoryId, accounts]);

  // Reset override when amount or source account changes
  useEffect(() => {
    setOverrideMaintaining(false);
  }, [amountInput, accountId, mode]);

  const sourceAccount = useMemo(
    () => accounts.find((a) => a.id === accountId) ?? null,
    [accounts, accountId],
  );
  const destAccount = useMemo(
    () => accounts.find((a) => a.id === toAccountId) ?? null,
    [accounts, toAccountId],
  );

  const sourceAllocs = useMemo(
    () => allocations.filter((a) => a.account_id === accountId),
    [allocations, accountId],
  );
  const targetAccountIdForSplit = mode === "transfer" ? toAccountId : accountId;
  const targetAllocs = useMemo(
    () => allocations.filter((a) => a.account_id === targetAccountIdForSplit),
    [allocations, targetAccountIdForSplit],
  );

  const parsedAmount = parseAmount(amountInput);
  const amountCentavos =
    Number.isFinite(parsedAmount) && parsedAmount > 0
      ? toCentavos(parsedAmount)
      : 0;

  const maintainingCheck = useMemo(() => {
    if (!sourceAccount || (mode !== "expense" && mode !== "transfer") || amountCentavos <= 0) {
      return null;
    }
    return checkMaintainingBalance(
      sourceAccount.total_balance,
      sourceAccount.maintaining_balance,
      amountCentavos,
    );
  }, [sourceAccount, mode, amountCentavos]);

  const targetAccountForSplit =
    mode === "transfer" ? destAccount : sourceAccount;

  const inflowBreakdown = useMemo(() => {
    if (
      (mode !== "income" && mode !== "transfer") ||
      !targetAccountForSplit ||
      amountCentavos <= 0
    ) {
      return null;
    }
    return getAllocatableInflow(
      targetAccountForSplit.total_balance,
      targetAccountForSplit.maintaining_balance,
      amountCentavos,
    );
  }, [mode, targetAccountForSplit, amountCentavos]);

  const autoSplitPreview = useMemo(() => {
    if (
      (mode !== "income" && mode !== "transfer") ||
      routeMode !== "auto" ||
      !inflowBreakdown ||
      inflowBreakdown.allocatable <= 0 ||
      targetAllocs.length === 0
    ) {
      return null;
    }
    return splitAmountByTargets(
      inflowBreakdown.allocatable,
      targetAllocs.map((a) => ({
        categoryId: a.category_id,
        targetPercent: a.target_percent,
      })),
    );
  }, [mode, routeMode, inflowBreakdown, targetAllocs]);

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (!sourceAccount) {
      setError("Please add an account first.");
      return;
    }
    if (amountCentavos <= 0) {
      setError("Please enter an amount greater than zero.");
      return;
    }
    if (maintainingCheck?.dipsIntoMaintaining && !overrideMaintaining) {
      setError("Please confirm the maintaining balance override to continue.");
      return;
    }
    if (mode === "transfer") {
      if (!destAccount) {
        setError("Please choose a destination account.");
        return;
      }
      if (destAccount.id === sourceAccount.id) {
        setError("Source and destination accounts must be different.");
        return;
      }
    }
    if (
      (mode === "income" || mode === "transfer") &&
      routeMode === "single" &&
      !toCategoryId
    ) {
      setError("Please select a target envelope.");
      return;
    }

    setError(null);
    setSubmitting(true);
    try {
      if (mode === "expense") {
        await onRecordExpense({
          accountId: sourceAccount.id,
          categoryId: categoryId || null,
          amount: amountCentavos,
          note,
          occurredAt: dateInput,
        });
      } else if (mode === "income") {
        await onRecordIncome({
          accountId: sourceAccount.id,
          amount: amountCentavos,
          routeMode,
          targetCategoryId: routeMode === "single" ? toCategoryId : null,
          note,
          occurredAt: dateInput,
        });
      } else if (destAccount) {
        await onRecordTransfer({
          fromAccountId: sourceAccount.id,
          fromCategoryId: categoryId || null,
          toAccountId: destAccount.id,
          toRouteMode: routeMode,
          toCategoryId: routeMode === "single" ? toCategoryId : null,
          amount: amountCentavos,
          note,
          occurredAt: dateInput,
        });
      }
      saveLastTxPref(mode, {
        accountId: sourceAccount.id,
        toAccountId: mode === "transfer" ? destAccount?.id : undefined,
        categoryId: categoryId || undefined,
        routeMode,
        toCategoryId: routeMode === "single" ? toCategoryId || undefined : undefined,
      });

      if (keepOpenAfterSaveRef.current) {
        keepOpenAfterSaveRef.current = false;
        setAmountInput("");
        setNote("");
        setOverrideMaintaining(false);
        setBatchNotice("Saved — ready for next entry.");
        window.setTimeout(() => amountRef.current?.focus(), 40);
      } else {
        onClose();
      }
    } catch (err) {
      keepOpenAfterSaveRef.current = false;
      setError(getErrorMessage(err, "Could not record transaction."));
    } finally {
      setSubmitting(false);
    }
  };

  const selectClass =
    "h-10 w-full rounded-[var(--radius-md)] bg-[var(--input-bg)] border border-transparent px-3 text-sm text-[var(--fg-primary)] transition-all duration-200 ease-smooth focus:outline-none focus:bg-[var(--bg-surface)] focus:border-[var(--input-focus)] focus:shadow-[var(--shadow-focus)]";

  return (
    <Modal
      open={open}
      onClose={onClose}
      title={
        mode === "expense"
          ? "Record expense"
          : mode === "income"
            ? "Record income"
            : "Transfer funds"
      }
      subtitle={
        accounts.length === 0
          ? "Add an account first to record transactions."
          : undefined
      }
      footer={
        <>
          <Button variant="secondary" size="sm" onClick={onClose}>
            Cancel
          </Button>
          <Button
            variant="secondary"
            size="sm"
            type="submit"
            form="transaction-form"
            disabled={submitting || accounts.length === 0}
            onClick={() => {
              keepOpenAfterSaveRef.current = true;
            }}
          >
            Save &amp; add another
          </Button>
          <Button
            variant={maintainingCheck?.dipsIntoMaintaining ? "danger" : "primary"}
            size="sm"
            type="submit"
            form="transaction-form"
            disabled={submitting || accounts.length === 0}
            onClick={() => {
              keepOpenAfterSaveRef.current = false;
            }}
          >
            {submitting
              ? "Saving..."
              : maintainingCheck?.dipsIntoMaintaining
                ? "Override & record"
                : mode === "expense"
                  ? "Record expense"
                  : mode === "income"
                    ? "Record income"
                    : "Transfer"}
          </Button>
        </>
      }
    >
      {accounts.length === 0 ? (
        <p className="py-4 text-center text-xs text-[var(--fg-muted)]">
          You don&apos;t have any active accounts yet. Create a card, wallet, or
          e-wallet first.
        </p>
      ) : (
        <form
          id="transaction-form"
          onSubmit={handleSubmit}
          className="space-y-4 max-h-[68vh] overflow-y-auto pr-1"
        >
          {/* Mode Switcher */}
          <div className="grid grid-cols-3 rounded-full bg-[var(--bg-subtle)] p-1">
            {(
              [
                { id: "expense", label: "Expense" },
                { id: "income", label: "Income" },
                { id: "transfer", label: "Transfer" },
              ] as const
            ).map((item) => (
              <button
                key={item.id}
                type="button"
                onClick={() => {
                  setMode(item.id);
                  applyDefaultsForMode(item.id);
                  setError(null);
                  setBatchNotice(null);
                }}
                className={`relative rounded-full py-1.5 text-xs font-medium transition-colors cursor-pointer ${
                  mode === item.id
                    ? "text-[var(--fg-primary)]"
                    : "text-[var(--fg-secondary)] hover:text-[var(--fg-primary)]"
                }`}
              >
                {mode === item.id && (
                  <motion.span
                    layoutId="tx-mode-pill"
                    transition={SPRING_CRISP}
                    className="absolute inset-0 rounded-full bg-[var(--bg-surface)] shadow-[var(--shadow-sm)]"
                  />
                )}
                <span className="relative z-10">{item.label}</span>
              </button>
            ))}
          </div>

          {batchNotice && (
            <p className="inline-flex items-center gap-1.5 text-xs text-[var(--fin-income)]">
              <CheckCircle2 className="h-3.5 w-3.5" />
              {batchNotice}
            </p>
          )}

          {/* Amount & Date */}
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <Input
              ref={amountRef}
              label="Amount"
              prefixText={getCurrencySymbol(currency)}
              mono
              inputMode="decimal"
              placeholder="0.00"
              value={amountInput}
              onChange={(e) => {
                setAmountInput(e.target.value);
                if (batchNotice) setBatchNotice(null);
              }}
              autoFocus
            />
            <Input
              label="Date"
              type="date"
              value={dateInput}
              onChange={(e) => setDateInput(e.target.value)}
            />
          </div>

          {/* Source Account */}
          <div className="space-y-1.5">
            <label className="text-xs font-medium text-[var(--fg-secondary)]">
              {mode === "transfer"
                ? "From account"
                : mode === "income"
                  ? "Deposit to account"
                  : "Account"}
            </label>
            <select
              value={accountId}
              onChange={(e) => {
                setAccountId(e.target.value);
                setCategoryId("");
                if (mode === "income") setToCategoryId("");
              }}
              className={selectClass}
            >
              {accounts.map((acc) => (
                <option key={acc.id} value={acc.id}>
                  {acc.name} · Spendable{" "}
                  {formatMoney(
                    getSpendableBalance(acc.total_balance, acc.maintaining_balance),
                    currency,
                  )}
                </option>
              ))}
            </select>
          </div>

          {/* Source Envelope (Expense & Transfer) */}
          {(mode === "expense" || mode === "transfer") && (
            <div className="space-y-1.5">
              <label className="text-xs font-medium text-[var(--fg-secondary)]">
                {mode === "transfer" ? "Pull from envelope" : "Category envelope"}
              </label>
              <select
                value={categoryId}
                onChange={(e) => setCategoryId(e.target.value)}
                className={selectClass}
              >
                <option value="">Unallocated</option>
                {sourceAllocs.map((al) => {
                  const cat = categories.find((c) => c.id === al.category_id);
                  return (
                    <option key={al.id} value={al.category_id}>
                      {cat?.name ?? "Category"} ({formatMoney(al.allocated_amount, currency)})
                    </option>
                  );
                })}
              </select>
            </div>
          )}

          {/* Maintaining Balance Guard Warning */}
          {maintainingCheck?.dipsIntoMaintaining && sourceAccount && (
            <div className="rounded-[var(--radius-md)] bg-[var(--fin-warning-bg)] p-3.5 space-y-2.5">
              <div className="flex items-start gap-2 text-xs text-[var(--fin-warning)]">
                <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
                <div className="space-y-0.5">
                  <p className="font-semibold">
                    Dips into maintaining balance
                  </p>
                  <p className="opacity-90">
                    {sourceAccount.name} will drop to{" "}
                    <span className="font-money font-medium">
                      {formatMoney(maintainingCheck.newTotal, currency)}
                    </span>{" "}
                    ({formatMoney(maintainingCheck.deficit, currency)} below its{" "}
                    {formatMoney(sourceAccount.maintaining_balance, currency)}{" "}
                    reserve).
                  </p>
                </div>
              </div>
              <label className="flex items-center gap-2 text-xs font-medium text-[var(--fin-warning)] cursor-pointer">
                <input
                  type="checkbox"
                  checked={overrideMaintaining}
                  onChange={(e) => setOverrideMaintaining(e.target.checked)}
                  className="h-4 w-4 rounded accent-[var(--fin-warning)] cursor-pointer"
                />
                <span>Override maintaining reserve for this transaction</span>
              </label>
            </div>
          )}

          {/* Destination Account (Transfer only) */}
          {mode === "transfer" && (
            <>
              <div className="flex justify-center">
                <span className="flex h-7 w-7 items-center justify-center rounded-full bg-[var(--bg-subtle)] text-[var(--fg-muted)]">
                  <ArrowDown className="h-3.5 w-3.5" />
                </span>
              </div>

              <div className="space-y-1.5">
                <label className="text-xs font-medium text-[var(--fg-secondary)]">
                  To account
                </label>
                <select
                  value={toAccountId}
                  onChange={(e) => {
                    setToAccountId(e.target.value);
                    setToCategoryId("");
                  }}
                  className={selectClass}
                >
                  {accounts.map((acc) => (
                    <option key={acc.id} value={acc.id}>
                      {acc.name} ({formatMoney(acc.total_balance, currency)})
                    </option>
                  ))}
                </select>
              </div>
            </>
          )}

          {/* Destination Allocation Routing (Income & Transfer) */}
          {(mode === "income" || mode === "transfer") && (
            <div className="space-y-2.5 rounded-[var(--radius-md)] bg-[var(--bg-subtle)]/75 p-3.5">
              <div className="flex items-center justify-between gap-2">
                <span className="inline-flex items-center gap-1.5 text-xs font-medium text-[var(--fg-secondary)]">
                  <Sparkles className="h-3.5 w-3.5 text-[var(--accent)]" />
                  Envelope routing
                </span>
                <div className="inline-flex rounded-full bg-[var(--bg-surface)] p-0.5 text-[11px]">
                  {(
                    [
                      { id: "auto", label: "Auto %" },
                      { id: "single", label: "Single" },
                      { id: "unallocated", label: "Unallocated" },
                    ] as const
                  ).map((opt) => (
                    <button
                      key={opt.id}
                      type="button"
                      onClick={() => setRouteMode(opt.id)}
                      className={`rounded-full px-2.5 py-0.5 font-medium transition-colors cursor-pointer ${
                        routeMode === opt.id
                          ? "bg-[var(--accent)] text-white"
                          : "text-[var(--fg-secondary)] hover:text-[var(--fg-primary)]"
                      }`}
                    >
                      {opt.label}
                    </button>
                  ))}
                </div>
              </div>

              {routeMode === "single" && (
                <select
                  value={toCategoryId}
                  onChange={(e) => setToCategoryId(e.target.value)}
                  className={selectClass}
                >
                  <option value="">Select destination envelope...</option>
                  {targetAllocs.map((al) => {
                    const cat = categories.find((c) => c.id === al.category_id);
                    return (
                      <option key={al.id} value={al.category_id}>
                        {cat?.name ?? "Category"} ({al.target_percent}%)
                      </option>
                    );
                  })}
                </select>
              )}

              {inflowBreakdown && inflowBreakdown.reserveTopUp > 0 && (
                <p className="rounded-[var(--radius-sm)] bg-[var(--fin-warning-bg)] px-2.5 py-1.5 text-[11px] font-medium text-[var(--fin-warning)]">
                  {formatMoney(inflowBreakdown.reserveTopUp, currency)} restores
                  maintaining reserve ·{" "}
                  {formatMoney(inflowBreakdown.allocatable, currency)} splits
                  into envelopes
                </p>
              )}

              {routeMode === "auto" && targetAllocs.length === 0 && (
                <p className="text-[11px] text-[var(--fg-muted)]">
                  No envelopes configured on this account yet — full amount goes
                  to Unallocated.
                </p>
              )}

              {routeMode === "auto" && autoSplitPreview && (
                <div className="space-y-1.5 pt-1 text-xs">
                  {targetAllocs.map((al) => {
                    const cat = categories.find((c) => c.id === al.category_id);
                    const delta = autoSplitPreview.allocations[al.category_id] ?? 0;
                    return (
                      <div
                        key={al.id}
                        className="flex items-center justify-between text-[var(--fg-secondary)]"
                      >
                        <span className="flex items-center gap-1.5">
                          <span
                            className="h-2 w-2 rounded-full"
                            style={{ backgroundColor: cat?.color ?? "#5b7cfa" }}
                          />
                          {cat?.name ?? "Category"} ({al.target_percent}%)
                        </span>
                        <span className="font-money font-medium text-[var(--fin-income)]">
                          +{formatMoney(delta, currency)}
                        </span>
                      </div>
                    );
                  })}
                  {autoSplitPreview.unallocated > 0 && (
                    <div className="flex items-center justify-between text-[var(--fg-muted)] border-t border-[var(--border-subtle)] pt-1.5">
                      <span>Unallocated</span>
                      <span className="font-money">
                        +{formatMoney(autoSplitPreview.unallocated, currency)}
                      </span>
                    </div>
                  )}
                </div>
              )}
            </div>
          )}

          {/* Note */}
          <Input
            label="Note (optional)"
            placeholder={
              mode === "expense"
                ? "e.g. Grocery run, Electric bill"
                : mode === "income"
                  ? "e.g. Monthly salary, Freelance"
                  : "e.g. ATM withdrawal, Cash-in"
            }
            value={note}
            onChange={(e) => setNote(e.target.value)}
          />

          {error && <p className="text-xs text-[var(--fin-expense)]">{error}</p>}
        </form>
      )}
    </Modal>
  );
}
