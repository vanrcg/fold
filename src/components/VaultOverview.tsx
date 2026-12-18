import { useEffect, useMemo, useState } from "react";
import { AnimatePresence, motion } from "motion/react";
import {
  AlertTriangle,
  Archive,
  ArchiveRestore,
  CalendarClock,
  ChevronDown,
  ChevronUp,
  CreditCard,
  Lock,
  Pencil,
  PieChart,
  Plus,
  RefreshCw,
  SlidersHorizontal,
  Smartphone,
  Trash2,
  Wallet,
} from "lucide-react";
import type {
  Account,
  AccountAllocation,
  AccountType,
  Category,
  RecurringTransaction,
} from "../types/domain";
import {
  formatMoney,
  getSpendableBalance,
  rebalanceEnvelopes,
} from "../lib/finance";
import { getTodayIsoDate } from "../lib/export";
import { EASE_SMOOTH, STAGGER_CONTAINER, STAGGER_ITEM } from "../lib/motion";
import { AnimatedMoney } from "./ui/AnimatedMoney";
import { Badge } from "./ui/Badge";
import { Button } from "./ui/Button";
import { Card } from "./ui/Card";
import { EnvelopeBar } from "./ui/EnvelopeBar";
import { Logo } from "./ui/Logo";
import { Modal } from "./ui/Modal";
import { CARD_COLOR_PRESETS, VisualCard } from "./accounts/VisualCard";
import { AccountTile } from "./accounts/AccountTile";

interface VaultOverviewProps {
  accounts: Account[];
  archivedAccounts: Account[];
  categories: Category[];
  allocations: AccountAllocation[];
  recurring: RecurringTransaction[];
  currency: string;
  selectedAccountId: string | null;
  onSelectAccount: (accountId: string | null) => void;
  onAddAccount: (defaultType?: AccountType) => void;
  onEditAccount: (account: Account) => void;
  onArchiveAccount: (account: Account) => void;
  onRestoreAccount: (account: Account) => void;
  onDeleteAccount: (account: Account) => Promise<void>;
  onEditAllocations: (account: Account) => void;
  onRebalanceAccount: (account: Account) => void;
  onPostRecurring: (item: RecurringTransaction) => Promise<void>;
  onQuickSpendEnvelope: (accountId: string, categoryId: string) => void;
}

export function VaultOverview({
  accounts,
  archivedAccounts,
  categories,
  allocations,
  recurring,
  currency,
  selectedAccountId,
  onSelectAccount,
  onAddAccount,
  onEditAccount,
  onArchiveAccount,
  onRestoreAccount,
  onDeleteAccount,
  onEditAllocations,
  onRebalanceAccount,
  onPostRecurring,
  onQuickSpendEnvelope,
}: VaultOverviewProps) {
  const [archivedOpen, setArchivedOpen] = useState(false);
  const [mobileInspectorOpen, setMobileInspectorOpen] = useState(false);
  const [confirmDeleteAccount, setConfirmDeleteAccount] =
    useState<Account | null>(null);
  const [deletingAccount, setDeletingAccount] = useState(false);

  const handleSelectAccountCard = (accountId: string) => {
    onSelectAccount(accountId);
    if (typeof window !== "undefined" && window.innerWidth < 1024) {
      setMobileInspectorOpen(true);
    }
  };
  useEffect(() => {
    if (accounts.length === 0) {
      if (selectedAccountId !== null) onSelectAccount(null);
      return;
    }
    if (!selectedAccountId || !accounts.some((a) => a.id === selectedAccountId)) {
      onSelectAccount(accounts[0].id);
    }
  }, [accounts, selectedAccountId, onSelectAccount]);

  const selected = useMemo(
    () => accounts.find((a) => a.id === selectedAccountId) ?? accounts[0] ?? null,
    [accounts, selectedAccountId],
  );

  const totals = useMemo(() => {
    let netWorth = 0;
    let spendable = 0;
    let reserved = 0;
    for (const acc of accounts) {
      netWorth += acc.total_balance;
      spendable += getSpendableBalance(acc.total_balance, acc.maintaining_balance);
      reserved += acc.maintaining_balance;
    }
    return { netWorth, spendable, reserved };
  }, [accounts]);

  const allocationsByAccount = useMemo(() => {
    const map = new Map<string, AccountAllocation[]>();
    for (const al of allocations) {
      const list = map.get(al.account_id);
      if (list) list.push(al);
      else map.set(al.account_id, [al]);
    }
    return map;
  }, [allocations]);

  const categoryMap = useMemo(
    () => new Map(categories.map((c) => [c.id, c])),
    [categories],
  );

  const selectedAllocations = useMemo(
    () => (selected ? (allocationsByAccount.get(selected.id) ?? []) : []),
    [allocationsByAccount, selected],
  );

  const selectedSpendable = selected
    ? getSpendableBalance(selected.total_balance, selected.maintaining_balance)
    : 0;

  const selectedTargetSplit = useMemo(() => {
    if (!selected) return null;
    return rebalanceEnvelopes(
      selected.total_balance,
      selected.maintaining_balance,
      selectedAllocations.map((a) => ({
        categoryId: a.category_id,
        targetPercent: a.target_percent,
      })),
    );
  }, [selected, selectedAllocations]);

  const selectedAllocatedSum = selectedAllocations.reduce(
    (sum, a) => sum + a.allocated_amount,
    0,
  );
  const selectedUnallocated = selectedSpendable - selectedAllocatedSum;

  if (accounts.length === 0) {
    return (
      <div className="mx-auto flex min-h-[72vh] max-w-2xl flex-col items-center justify-center text-center">
        <Card className="w-full p-10 space-y-6">
          <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-2xl bg-[var(--bg-subtle)] text-[var(--fg-primary)]">
            <Logo size={30} />
          </div>
          <div className="space-y-1.5">
            <h2 className="text-xl font-semibold tracking-[-0.025em] text-[var(--fg-primary)]">
              Welcome to Fold
            </h2>
            <p className="text-xs font-medium text-[var(--fg-muted)]">
              Your money, neatly folded.
            </p>
            <p className="mx-auto max-w-md pt-1 text-sm text-[var(--fg-secondary)]">
              Add your first card, cash wallet, or e-wallet to track balances,
              maintaining reserves, and dynamic budget envelopes.
            </p>
          </div>

          <div className="grid grid-cols-1 gap-3 pt-2 sm:grid-cols-3">
            <button
              type="button"
              onClick={() => onAddAccount("card")}
              className="flex flex-col items-center gap-2 rounded-[var(--radius-md)] bg-[var(--bg-subtle)] p-4 text-xs font-medium text-[var(--fg-primary)] transition-all duration-200 ease-smooth hover:-translate-y-0.5 hover:bg-[var(--bg-hover)] cursor-pointer"
            >
              <CreditCard className="h-5 w-5 text-[var(--accent)]" />
              <span>Add a Card</span>
            </button>
            <button
              type="button"
              onClick={() => onAddAccount("wallet")}
              className="flex flex-col items-center gap-2 rounded-[var(--radius-md)] bg-[var(--bg-subtle)] p-4 text-xs font-medium text-[var(--fg-primary)] transition-all duration-200 ease-smooth hover:-translate-y-0.5 hover:bg-[var(--bg-hover)] cursor-pointer"
            >
              <Wallet className="h-5 w-5 text-[var(--fin-income)]" />
              <span>Add a Wallet</span>
            </button>
            <button
              type="button"
              onClick={() => onAddAccount("e_wallet")}
              className="flex flex-col items-center gap-2 rounded-[var(--radius-md)] bg-[var(--bg-subtle)] p-4 text-xs font-medium text-[var(--fg-primary)] transition-all duration-200 ease-smooth hover:-translate-y-0.5 hover:bg-[var(--bg-hover)] cursor-pointer"
            >
              <Smartphone className="h-5 w-5 text-[var(--fin-transfer)]" />
              <span>Add an E-Wallet</span>
            </button>
          </div>

          <div className="pt-1">
            <Button
              variant="primary"
              leftIcon={<Plus className="h-4 w-4" />}
              onClick={() => onAddAccount("card")}
            >
              Add your first account
            </Button>
          </div>
        </Card>
      </div>
    );
  }

  const cards = accounts.filter((a) => a.type === "card");
  const wallets = accounts.filter((a) => a.type !== "card");
  const today = getTodayIsoDate();
  const dueRecurring = recurring.filter(
    (r) => r.is_active === 1 && r.next_due_date <= today,
  );

  return (
    <div className="mx-auto grid max-w-[1280px] grid-cols-1 gap-6 lg:grid-cols-12">
      {/* LEFT BENTO COLUMN (7 cols) */}
      <div className="space-y-6 lg:col-span-7">
        {/* Soft Due Recurring Reminder Banner */}
        {dueRecurring.length > 0 && (
          <Card className="p-4 space-y-2.5 border-[var(--accent)]/25">
            <div className="flex items-center gap-2 text-xs font-medium text-[var(--accent)]">
              <CalendarClock className="h-4 w-4" />
              <span>
                {dueRecurring.length}{" "}
                {dueRecurring.length === 1 ? "scheduled item is" : "scheduled items are"}{" "}
                due
              </span>
            </div>
            <div className="space-y-2">
              {dueRecurring.map((item) => (
                <div
                  key={item.id}
                  className="flex items-center justify-between gap-3 rounded-[var(--radius-md)] bg-[var(--bg-subtle)]/75 px-3.5 py-2 text-xs"
                >
                  <div className="min-w-0">
                    <span className="font-medium text-[var(--fg-primary)]">
                      {item.name}
                    </span>
                    <span className="ml-2 font-money text-[var(--fg-secondary)]">
                      {item.type === "income" ? "+" : "-"}
                      {formatMoney(item.amount, currency)}
                    </span>
                  </div>
                  <Button
                    variant="primary"
                    size="sm"
                    onClick={() => onPostRecurring(item)}
                  >
                    Post now
                  </Button>
                </div>
              ))}
            </div>
          </Card>
        )}

        {/* Net Worth Masthead */}
        <Card className="p-7">
          <div className="flex flex-col gap-6 sm:flex-row sm:items-end sm:justify-between">
            <div>
              <p className="text-xs font-medium text-[var(--fg-muted)]">
                Total balance
              </p>
              <p className="mt-1 text-4xl font-semibold tracking-tight text-[var(--fg-primary)]">
                <AnimatedMoney value={totals.netWorth} currency={currency} />
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-3">
              <div className="rounded-[var(--radius-md)] bg-[var(--fin-income-bg)] px-3.5 py-2">
                <span className="block text-[11px] font-medium text-[var(--fin-income)]">
                  Spendable
                </span>
                <span className="mt-0.5 block text-sm font-semibold text-[var(--fin-income)]">
                  <AnimatedMoney value={totals.spendable} currency={currency} />
                </span>
              </div>

              <div className="rounded-[var(--radius-md)] bg-[var(--fin-warning-bg)] px-3.5 py-2">
                <span className="inline-flex items-center gap-1 text-[11px] font-medium text-[var(--fin-warning)]">
                  <Lock className="h-2.5 w-2.5" />
                  Reserved
                </span>
                <span className="mt-0.5 block text-sm font-semibold text-[var(--fin-warning)]">
                  <AnimatedMoney value={totals.reserved} currency={currency} />
                </span>
              </div>
            </div>
          </div>
        </Card>

        {/* Cards Section */}
        <section className="space-y-3.5">
          <div className="flex items-center justify-between px-1">
            <div className="flex items-center gap-2">
              <h2 className="text-sm font-semibold text-[var(--fg-primary)]">
                Cards
              </h2>
              <span className="text-xs text-[var(--fg-muted)]">
                {cards.length}
              </span>
            </div>
            <Button
              variant="ghost"
              size="sm"
              leftIcon={<Plus className="h-3.5 w-3.5" />}
              onClick={() => onAddAccount("card")}
            >
              Add card
            </Button>
          </div>

          {cards.length === 0 ? (
            <Card className="flex items-center justify-between p-5">
              <p className="text-xs text-[var(--fg-secondary)]">
                No cards yet. Add a card to track its maintaining balance.
              </p>
              <Button
                variant="secondary"
                size="sm"
                leftIcon={<Plus className="h-3.5 w-3.5" />}
                onClick={() => onAddAccount("card")}
              >
                Add card
              </Button>
            </Card>
          ) : (
            <motion.div
              variants={STAGGER_CONTAINER}
              initial="hidden"
              animate="visible"
              className="grid grid-cols-1 gap-4 sm:grid-cols-2"
            >
              {cards.map((card) => {
                const preset =
                  CARD_COLOR_PRESETS.find((p) => p.id === card.visual_color) ??
                  CARD_COLOR_PRESETS[0];
                return (
                  <motion.div key={card.id} variants={STAGGER_ITEM}>
                    <VisualCard
                      name={card.name}
                      issuer={card.issuer}
                      totalBalance={card.total_balance}
                      maintainingBalance={card.maintaining_balance}
                      network={card.card_network}
                      colorFrom={preset.from}
                      colorTo={preset.to}
                      ink={preset.ink}
                      currency={currency}
                      selected={selected?.id === card.id}
                      onClick={() => handleSelectAccountCard(card.id)}
                    />
                  </motion.div>
                );
              })}
            </motion.div>
          )}
        </section>

        {/* Wallet & E-Wallets Section */}
        <section className="space-y-3.5">
          <div className="flex items-center justify-between px-1">
            <div className="flex items-center gap-2">
              <h2 className="text-sm font-semibold text-[var(--fg-primary)]">
                Wallet & E-Wallets
              </h2>
              <span className="text-xs text-[var(--fg-muted)]">
                {wallets.length}
              </span>
            </div>
            <Button
              variant="ghost"
              size="sm"
              leftIcon={<Plus className="h-3.5 w-3.5" />}
              onClick={() => onAddAccount("e_wallet")}
            >
              Add wallet
            </Button>
          </div>

          {wallets.length === 0 ? (
            <Card className="flex items-center justify-between p-5">
              <p className="text-xs text-[var(--fg-secondary)]">
                No cash wallets or e-wallets yet.
              </p>
              <div className="flex items-center gap-2">
                <Button
                  variant="secondary"
                  size="sm"
                  onClick={() => onAddAccount("wallet")}
                >
                  + Wallet
                </Button>
                <Button
                  variant="secondary"
                  size="sm"
                  onClick={() => onAddAccount("e_wallet")}
                >
                  + E-Wallet
                </Button>
              </div>
            </Card>
          ) : (
            <motion.div
              variants={STAGGER_CONTAINER}
              initial="hidden"
              animate="visible"
              className="grid grid-cols-1 gap-4 sm:grid-cols-3"
            >
              {wallets.map((acc) => (
                <motion.div key={acc.id} variants={STAGGER_ITEM}>
                  <AccountTile
                    kind={acc.type === "wallet" ? "wallet" : "e_wallet"}
                    name={acc.name}
                    provider={acc.issuer}
                    totalBalance={acc.total_balance}
                    maintainingBalance={acc.maintaining_balance}
                    currency={currency}
                    selected={selected?.id === acc.id}
                    onClick={() => handleSelectAccountCard(acc.id)}
                  />
                </motion.div>
              ))}
            </motion.div>
          )}
        </section>
      </div>

      {/* RIGHT FOCUS STAGE (5 cols, desktop >= lg): Live Dynamic Budget Allocation Inspector */}
      {selected && (
        <div className="hidden lg:block lg:col-span-5">
          <AnimatePresence mode="wait">
            <motion.div
              key={selected.id}
              initial={{ opacity: 0, y: 8 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -6 }}
              transition={{ duration: 0.22, ease: EASE_SMOOTH }}
              className="sticky top-[calc(var(--topbar-height)+0.5rem)]"
            >
              <Card className="space-y-6 p-7">
            {/* Header */}
            <div className="flex items-start justify-between gap-3">
              <div className="min-w-0">
                <p className="text-xs text-[var(--fg-muted)]">
                  {selected.issuer ? `${selected.issuer} · ` : ""}
                  {selected.type === "card"
                    ? "Card"
                    : selected.type === "wallet"
                      ? "Wallet"
                      : "E-Wallet"}
                </p>
                <h2 className="mt-0.5 truncate text-xl font-semibold tracking-tight text-[var(--fg-primary)]">
                  {selected.name}
                </h2>
              </div>

              <div className="flex items-center gap-1.5">
                <Button
                  variant="secondary"
                  size="sm"
                  leftIcon={<Pencil className="h-3.5 w-3.5" />}
                  onClick={() => onEditAccount(selected)}
                >
                  Edit
                </Button>
                <Button
                  variant="ghost"
                  size="sm"
                  title="Archive account"
                  aria-label="Archive account"
                  onClick={() => onArchiveAccount(selected)}
                >
                  <Archive className="h-3.5 w-3.5" />
                </Button>
              </div>
            </div>

            {/* Balance Strip */}
            <div className="grid grid-cols-3 gap-2 rounded-[var(--radius-md)] bg-[var(--bg-subtle)] p-4">
              <div>
                <span className="block text-[11px] text-[var(--fg-muted)]">
                  Total
                </span>
                <span className="mt-0.5 block font-money text-sm font-medium text-[var(--fg-primary)]">
                  {formatMoney(selected.total_balance, currency)}
                </span>
              </div>
              <div>
                <span className="block text-[11px] text-[var(--fg-muted)]">
                  Maintaining
                </span>
                <span className="mt-0.5 block font-money text-sm font-medium text-[var(--fin-warning)]">
                  {formatMoney(selected.maintaining_balance, currency)}
                </span>
              </div>
              <div>
                <span className="block text-[11px] text-[var(--fg-muted)]">
                  Spendable
                </span>
                <span className="mt-0.5 block font-money text-sm font-semibold text-[var(--fin-income)]">
                  {formatMoney(selectedSpendable, currency)}
                </span>
              </div>
            </div>

            {/* Maintaining Warning */}
            {selected.total_balance < selected.maintaining_balance && (
              <div className="flex items-center gap-2.5 rounded-[var(--radius-md)] bg-[var(--fin-warning-bg)] px-4 py-3 text-xs font-medium text-[var(--fin-warning)]">
                <AlertTriangle className="h-4 w-4 shrink-0" />
                <span>
                  Below maintaining balance by{" "}
                  <span className="font-money">
                    {formatMoney(
                      selected.maintaining_balance - selected.total_balance,
                      currency,
                    )}
                  </span>
                </span>
              </div>
            )}

            {/* Dynamic Envelopes */}
            <div className="space-y-4 border-t border-[var(--border-subtle)] pt-5">
              <div className="flex items-center justify-between gap-2">
                <h3 className="text-sm font-semibold text-[var(--fg-primary)]">
                  Budget allocation
                </h3>
                <div className="flex items-center gap-1.5">
                  {selectedAllocations.length > 0 && (
                    <Button
                      variant="ghost"
                      size="sm"
                      leftIcon={<RefreshCw className="h-3.5 w-3.5" />}
                      onClick={() => onRebalanceAccount(selected)}
                    >
                      Rebalance
                    </Button>
                  )}
                  <Button
                    variant="secondary"
                    size="sm"
                    leftIcon={<SlidersHorizontal className="h-3.5 w-3.5" />}
                    onClick={() => onEditAllocations(selected)}
                  >
                    {selectedAllocations.length > 0 ? "Edit" : "Allocate"}
                  </Button>
                </div>
              </div>

              {selectedAllocations.length === 0 ? (
                <div className="flex flex-col items-center justify-center gap-2.5 rounded-[var(--radius-md)] bg-[var(--bg-subtle)]/65 px-4 py-7 text-center">
                  <PieChart className="h-5 w-5 text-[var(--fg-muted)]" />
                  <p className="text-xs font-medium text-[var(--fg-secondary)]">
                    {formatMoney(selectedSpendable, currency)} ready to allocate
                  </p>
                  <Button
                    variant="primary"
                    size="sm"
                    leftIcon={<SlidersHorizontal className="h-3.5 w-3.5" />}
                    onClick={() => onEditAllocations(selected)}
                  >
                    Set up envelopes
                  </Button>
                </div>
              ) : (
                <div className="space-y-4">
                  {selectedAllocations.map((al) => {
                    const cat = categoryMap.get(al.category_id);
                    return (
                      <EnvelopeBar
                        key={al.id}
                        name={cat?.name ?? "Category"}
                        color={cat?.color ?? "#5b7cfa"}
                        targetPercent={al.target_percent}
                        allocatedAmount={al.allocated_amount}
                        targetAmount={
                          selectedTargetSplit?.allocations[al.category_id] ?? 0
                        }
                        currency={currency}
                        onClick={() =>
                          onQuickSpendEnvelope(selected.id, al.category_id)
                        }
                      />
                    );
                  })}

                  <div className="flex items-center justify-between border-t border-[var(--border-subtle)] pt-3.5 text-[13px]">
                    <div className="flex items-center gap-2">
                      <span className="text-[var(--fg-muted)]">Unallocated</span>
                      {selectedUnallocated < 0 && (
                        <Badge tone="warning">Over-allocated</Badge>
                      )}
                    </div>
                    <span className="font-money font-medium text-[var(--fg-secondary)]">
                      {formatMoney(selectedUnallocated, currency)}
                    </span>
                  </div>
                </div>
              )}
            </div>
              </Card>
            </motion.div>
          </AnimatePresence>
        </div>
      )}

      {/* Collapsible Archived Accounts Section (consolidated from AccountsView) */}
      {archivedAccounts.length > 0 && (
        <section className="space-y-3 pt-2">
          <button
            type="button"
            onClick={() => setArchivedOpen((o) => !o)}
            className="flex items-center gap-2 text-xs font-medium text-[var(--fg-muted)] hover:text-[var(--fg-primary)] transition-colors cursor-pointer"
          >
            {archivedOpen ? (
              <ChevronUp className="h-3.5 w-3.5" />
            ) : (
              <ChevronDown className="h-3.5 w-3.5" />
            )}
            <span>Archived accounts ({archivedAccounts.length})</span>
          </button>

          {archivedOpen && (
            <Card
              padded={false}
              className="divide-y divide-[var(--border-subtle)] overflow-hidden"
            >
              {archivedAccounts.map((acc) => (
                <div
                  key={acc.id}
                  className="flex flex-wrap items-center justify-between gap-3 px-4 py-3 text-xs"
                >
                  <div className="min-w-0">
                    <p className="truncate font-medium text-[var(--fg-primary)]">
                      {acc.name}
                    </p>
                    <p className="font-money text-[11px] text-[var(--fg-muted)]">
                      {acc.type.replace("_", "-")} ·{" "}
                      {formatMoney(acc.total_balance, currency)}
                    </p>
                  </div>

                  <div className="flex items-center gap-2">
                    <Button
                      variant="secondary"
                      size="sm"
                      leftIcon={<ArchiveRestore className="h-3.5 w-3.5" />}
                      onClick={() => onRestoreAccount(acc)}
                    >
                      Restore
                    </Button>
                    <Button
                      variant="danger"
                      size="sm"
                      leftIcon={<Trash2 className="h-3.5 w-3.5" />}
                      onClick={() => setConfirmDeleteAccount(acc)}
                    >
                      Delete
                    </Button>
                  </div>
                </div>
              ))}
            </Card>
          )}
        </section>
      )}

      {/* Mobile Bottom-Sheet Account Inspector (< lg) */}
      <Modal
        open={mobileInspectorOpen && Boolean(selected)}
        onClose={() => setMobileInspectorOpen(false)}
        title={selected?.name ?? "Account"}
        subtitle={
          selected
            ? `${selected.issuer ? `${selected.issuer} · ` : ""}${
                selected.type === "card"
                  ? "Card"
                  : selected.type === "wallet"
                    ? "Wallet"
                    : "E-Wallet"
              }`
            : undefined
        }
      >
        {selected && (
          <div className="space-y-5 pb-2">
            {/* Quick account actions */}
            <div className="flex flex-wrap items-center gap-2">
              <Button
                variant="secondary"
                size="sm"
                leftIcon={<Pencil className="h-3.5 w-3.5" />}
                onClick={() => {
                  setMobileInspectorOpen(false);
                  onEditAccount(selected);
                }}
              >
                Edit
              </Button>
              <Button
                variant="secondary"
                size="sm"
                leftIcon={<Archive className="h-3.5 w-3.5" />}
                onClick={() => {
                  setMobileInspectorOpen(false);
                  onArchiveAccount(selected);
                }}
              >
                Archive
              </Button>
              {selectedAllocations.length > 0 && (
                <Button
                  variant="secondary"
                  size="sm"
                  leftIcon={<RefreshCw className="h-3.5 w-3.5" />}
                  onClick={() => {
                    setMobileInspectorOpen(false);
                    onRebalanceAccount(selected);
                  }}
                >
                  Rebalance
                </Button>
              )}
              <Button
                variant="primary"
                size="sm"
                leftIcon={<SlidersHorizontal className="h-3.5 w-3.5" />}
                onClick={() => {
                  setMobileInspectorOpen(false);
                  onEditAllocations(selected);
                }}
              >
                {selectedAllocations.length > 0 ? "Edit envelopes" : "Allocate"}
              </Button>
            </div>

            {/* Balance strip */}
            <div className="grid grid-cols-2 gap-3 rounded-[var(--radius-md)] bg-[var(--bg-subtle)] p-3.5 text-xs">
              <div>
                <p className="text-[var(--fg-muted)]">Total balance</p>
                <p className="mt-0.5 font-money text-sm font-semibold text-[var(--fg-primary)]">
                  {formatMoney(selected.total_balance, currency)}
                </p>
              </div>
              <div>
                <p className="text-[var(--fg-muted)]">Spendable</p>
                <p className="mt-0.5 font-money text-sm font-semibold text-[var(--fin-income)]">
                  {formatMoney(selectedSpendable, currency)}
                </p>
              </div>
              {selected.maintaining_balance > 0 && (
                <div className="col-span-2 flex items-center justify-between border-t border-[var(--border-subtle)] pt-2">
                  <span className="inline-flex items-center gap-1 text-[var(--fg-muted)]">
                    <Lock className="h-3 w-3" /> Maintaining reserve
                  </span>
                  <span className="font-money font-medium text-[var(--fg-secondary)]">
                    {formatMoney(selected.maintaining_balance, currency)}
                  </span>
                </div>
              )}
            </div>

            {/* Envelopes */}
            {selectedAllocations.length === 0 ? (
              <div className="flex flex-col items-center justify-center gap-2 rounded-[var(--radius-md)] bg-[var(--bg-subtle)]/65 px-4 py-6 text-center">
                <PieChart className="h-5 w-5 text-[var(--fg-muted)]" />
                <p className="text-xs font-medium text-[var(--fg-secondary)]">
                  {formatMoney(selectedSpendable, currency)} ready to allocate
                </p>
              </div>
            ) : (
              <div className="space-y-3.5">
                {selectedAllocations.map((al) => {
                  const cat = categoryMap.get(al.category_id);
                  return (
                    <EnvelopeBar
                      key={al.id}
                      name={cat?.name ?? "Category"}
                      color={cat?.color ?? "#5b7cfa"}
                      targetPercent={al.target_percent}
                      allocatedAmount={al.allocated_amount}
                      targetAmount={
                        selectedTargetSplit?.allocations[al.category_id] ?? 0
                      }
                      currency={currency}
                      onClick={() => {
                        setMobileInspectorOpen(false);
                        onQuickSpendEnvelope(selected.id, al.category_id);
                      }}
                    />
                  );
                })}
                <div className="flex items-center justify-between border-t border-[var(--border-subtle)] pt-3 text-xs">
                  <span className="text-[var(--fg-muted)]">Unallocated</span>
                  <span className="font-money font-medium text-[var(--fg-secondary)]">
                    {formatMoney(selectedUnallocated, currency)}
                  </span>
                </div>
              </div>
            )}
          </div>
        )}
      </Modal>

      <Modal
        open={Boolean(confirmDeleteAccount)}
        onClose={() => setConfirmDeleteAccount(null)}
        title="Delete account permanently?"
        subtitle="This permanently removes the account, its allocations, and its transaction history."
        footer={
          <>
            <Button
              variant="secondary"
              size="sm"
              onClick={() => setConfirmDeleteAccount(null)}
            >
              Cancel
            </Button>
            <Button
              variant="danger"
              size="sm"
              disabled={deletingAccount}
              onClick={async () => {
                if (!confirmDeleteAccount) return;
                setDeletingAccount(true);
                try {
                  await onDeleteAccount(confirmDeleteAccount);
                  setConfirmDeleteAccount(null);
                } finally {
                  setDeletingAccount(false);
                }
              }}
            >
              {deletingAccount ? "Deleting..." : "Delete permanently"}
            </Button>
          </>
        }
      >
        {confirmDeleteAccount && (
          <p className="text-xs leading-relaxed text-[var(--fg-secondary)]">
            Account{" "}
            <strong className="font-medium text-[var(--fg-primary)]">
              {confirmDeleteAccount.name}
            </strong>{" "}
            ({formatMoney(confirmDeleteAccount.total_balance, currency)}) will be
            deleted and cannot be recovered without a JSON backup.
          </p>
        )}
      </Modal>
    </div>
  );
}
