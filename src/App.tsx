import { useCallback, useEffect, useMemo, useState } from "react";
import { AnimatePresence, MotionConfig, motion } from "motion/react";
import type {
  Account,
  AccountAllocation,
  AccountType,
  BackupPayload,
  Category,
  RecurringTransaction,
  Transaction,
  TransactionType,
} from "./types/domain";
import { PAGE_VARIANTS } from "./lib/motion";
import {
  applyAccountRebalance,
  createAccount,
  createCategory,
  createRecurringTransaction,
  deleteAccountPermanently,
  deleteCategory,
  deleteRecurringTransaction,
  deleteTransactionWithRollback,
  exportFullBackup,
  getSettings,
  listAccounts,
  listAllAllocations,
  listCategories,
  listRecurringTransactions,
  listTransactions,
  postRecurringTransaction,
  recordExpense,
  recordIncome,
  recordTransfer,
  restoreFullBackup,
  saveAccountAllocations,
  setAccountArchived,
  updateAccount,
  updateSetting,
  updateTransactionMeta,
  type AllocationDraft,
  type CreateRecurringInput,
  type RecordExpenseInput,
  type RecordIncomeInput,
  type RecordTransferInput,
} from "./lib/db";
import {
  applyTheme,
  subscribeSystemTheme,
  type ResolvedTheme,
  type ThemeMode,
} from "./lib/theme";
import { AppShell, type NavSection } from "./components/layout/AppShell";
import { LaunchSplash } from "./components/layout/LaunchSplash";
import { VaultOverview } from "./components/VaultOverview";
import { AccountsView } from "./components/AccountsView";
import { BudgetsView } from "./components/BudgetsView";
import { TransactionsView } from "./components/TransactionsView";
import { AnalyticsView } from "./components/AnalyticsView";
import { SettingsView } from "./components/SettingsView";
import {
  AccountFormModal,
  type AccountFormValues,
} from "./components/accounts/AccountFormModal";
import { AllocationEditorModal } from "./components/budgets/AllocationEditorModal";
import { RebalanceModal } from "./components/budgets/RebalanceModal";
import { TransactionModal } from "./components/transactions/TransactionModal";
import "./App.css";

function App() {
  const [activeNav, setActiveNav] = useState<NavSection>("overview");
  const [themeMode, setThemeMode] = useState<ThemeMode>("system");
  const [resolvedTheme, setResolvedTheme] = useState<ResolvedTheme>(() =>
    applyTheme("system"),
  );
  const [currency, setCurrency] = useState<string>("PHP");
  const [allAccounts, setAllAccounts] = useState<Account[]>([]);
  const [categories, setCategories] = useState<Category[]>([]);
  const [allocations, setAllocations] = useState<AccountAllocation[]>([]);
  const [transactions, setTransactions] = useState<Transaction[]>([]);
  const [recurring, setRecurring] = useState<RecurringTransaction[]>([]);
  const [loading, setLoading] = useState<boolean>(true);
  const [showSplash, setShowSplash] = useState<boolean>(true);

  const [accountModalOpen, setAccountModalOpen] = useState(false);
  const [editingAccount, setEditingAccount] = useState<Account | null>(null);
  const [defaultModalType, setDefaultModalType] = useState<AccountType>("card");

  const [allocatingAccount, setAllocatingAccount] = useState<Account | null>(null);
  const [rebalancingAccount, setRebalancingAccount] = useState<Account | null>(null);

  const [txModalOpen, setTxModalOpen] = useState(false);
  const [txModalMode, setTxModalMode] = useState<TransactionType>("expense");
  const [selectedAccountId, setSelectedAccountId] = useState<string | null>(null);
  const [txPresetAccountId, setTxPresetAccountId] = useState<string | null>(null);
  const [txPresetCategoryId, setTxPresetCategoryId] = useState<string | null>(null);

  const refreshData = useCallback(async () => {
    const [settings, accounts, cats, allocs, txs, recs] = await Promise.all([
      getSettings(),
      listAccounts(true),
      listCategories(),
      listAllAllocations(),
      listTransactions(500),
      listRecurringTransactions(),
    ]);
    setThemeMode(settings.theme);
    setCurrency(settings.currency);
    setAllAccounts(accounts);
    setCategories(cats);
    setAllocations(allocs);
    setTransactions(txs);
    setRecurring(recs);
  }, []);

  useEffect(() => {
    setResolvedTheme(applyTheme(themeMode));
    if (themeMode !== "system") return;
    return subscribeSystemTheme((next) => {
      setResolvedTheme(applyTheme(next));
    });
  }, [themeMode]);

  useEffect(() => {
    let active = true;
    refreshData().finally(() => {
      if (active) setLoading(false);
    });
    return () => {
      active = false;
    };
  }, [refreshData]);

  const activeAccounts = useMemo(
    () => allAccounts.filter((a) => a.is_archived === 0),
    [allAccounts],
  );
  const archivedAccounts = useMemo(
    () => allAccounts.filter((a) => a.is_archived !== 0),
    [allAccounts],
  );

  const handleChangeTheme = (next: ThemeMode) => {
    setThemeMode(next);
    updateSetting("theme", next).catch(() => {});
  };

  const handleToggleTheme = () => {
    handleChangeTheme(resolvedTheme === "dark" ? "light" : "dark");
  };

  const handleChangeCurrency = (next: string) => {
    setCurrency(next);
    updateSetting("currency", next).catch(() => {});
  };

  // --- Account CRUD ---
  const handleOpenCreateAccount = (type: AccountType = "card") => {
    setEditingAccount(null);
    setDefaultModalType(type);
    setAccountModalOpen(true);
  };

  const handleOpenEditAccount = (account: Account) => {
    setEditingAccount(account);
    setDefaultModalType(account.type);
    setAccountModalOpen(true);
  };

  const handleSubmitAccount = async (values: AccountFormValues) => {
    if (editingAccount) {
      await updateAccount(editingAccount.id, values);
    } else {
      await createAccount(values);
    }
    await refreshData();
  };

  const handleArchiveAccount = async (account: Account) => {
    await setAccountArchived(account.id, true);
    await refreshData();
  };

  const handleRestoreAccount = async (account: Account) => {
    await setAccountArchived(account.id, false);
    await refreshData();
  };

  const handleDeleteAccount = async (account: Account) => {
    await deleteAccountPermanently(account.id);
    await refreshData();
  };

  // --- Categories & Dynamic Allocations ---
  const handleCreateCategory = async (
    name: string,
    color: string,
  ): Promise<Category> => {
    const created = await createCategory({ name, color });
    await refreshData();
    return created;
  };

  const handleDeleteCategory = async (id: string) => {
    await deleteCategory(id);
    await refreshData();
  };

  const handleSaveAllocations = async (
    account: Account,
    drafts: AllocationDraft[],
    applyToBalances: boolean,
  ) => {
    await saveAccountAllocations(account, drafts, applyToBalances);
    await refreshData();
  };

  const handleApplyRebalance = async (
    account: Account,
    accountAllocs: AccountAllocation[],
  ) => {
    await applyAccountRebalance(account, accountAllocs);
    await refreshData();
  };

  // --- Transactions & Transfers ---
  const handleOpenTransaction = useCallback(
    (
      mode: TransactionType,
      accountOverride?: string | null,
      categoryOverride?: string | null,
    ) => {
      setTxModalMode(mode);
      setTxPresetAccountId(accountOverride ?? selectedAccountId);
      setTxPresetCategoryId(categoryOverride ?? null);
      setTxModalOpen(true);
    },
    [selectedAccountId],
  );

  // Desktop keyboard shortcuts: E (Expense), I (Income), T (Transfer)
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.ctrlKey || e.metaKey || e.altKey) return;
      if (
        showSplash ||
        accountModalOpen ||
        Boolean(allocatingAccount) ||
        Boolean(rebalancingAccount) ||
        txModalOpen
      ) {
        return;
      }
      const target = e.target as HTMLElement | null;
      if (
        target &&
        (target.tagName === "INPUT" ||
          target.tagName === "TEXTAREA" ||
          target.tagName === "SELECT" ||
          target.isContentEditable)
      ) {
        return;
      }
      const key = e.key.toLowerCase();
      if (key === "e") {
        e.preventDefault();
        handleOpenTransaction("expense");
      } else if (key === "i") {
        e.preventDefault();
        handleOpenTransaction("income");
      } else if (key === "t") {
        e.preventDefault();
        handleOpenTransaction("transfer");
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [
    showSplash,
    accountModalOpen,
    allocatingAccount,
    rebalancingAccount,
    txModalOpen,
    handleOpenTransaction,
  ]);

  const handleRecordExpense = async (input: RecordExpenseInput) => {
    await recordExpense(input);
    await refreshData();
  };

  const handleRecordIncome = async (input: RecordIncomeInput) => {
    await recordIncome(input);
    await refreshData();
  };

  const handleRecordTransfer = async (input: RecordTransferInput) => {
    await recordTransfer(input);
    await refreshData();
  };

  const handleUpdateTransactionMeta = async (
    id: string,
    input: { note: string; occurredAt: string },
  ) => {
    await updateTransactionMeta(id, input);
    await refreshData();
  };

  const handleDeleteTransaction = async (tx: Transaction) => {
    await deleteTransactionWithRollback(tx);
    await refreshData();
  };

  // --- Recurring & Backup ---
  const handleCreateRecurring = async (input: CreateRecurringInput) => {
    await createRecurringTransaction(input);
    await refreshData();
  };

  const handleDeleteRecurring = async (id: string) => {
    await deleteRecurringTransaction(id);
    await refreshData();
  };

  const handlePostRecurring = async (item: RecurringTransaction) => {
    await postRecurringTransaction(item);
    await refreshData();
  };

  const handleRestoreBackup = async (payload: BackupPayload) => {
    await restoreFullBackup(payload);
    await refreshData();
  };

  const allocatingAccountAllocs = useMemo(
    () =>
      allocatingAccount
        ? allocations.filter((a) => a.account_id === allocatingAccount.id)
        : [],
    [allocations, allocatingAccount],
  );

  const rebalancingAccountAllocs = useMemo(
    () =>
      rebalancingAccount
        ? allocations.filter((a) => a.account_id === rebalancingAccount.id)
        : [],
    [allocations, rebalancingAccount],
  );

  return (
    <MotionConfig reducedMotion="user">
      <AppShell
        activeNav={activeNav}
        onSelectNav={setActiveNav}
        resolvedTheme={resolvedTheme}
        onToggleTheme={handleToggleTheme}
        onQuickAction={handleOpenTransaction}
      >
        {loading ? (
          <div className="mx-auto max-w-[1280px] py-16 text-center text-xs text-[var(--fg-muted)]">
            Loading accounts...
          </div>
        ) : (
          <AnimatePresence mode="wait">
            <motion.div
              key={activeNav}
              variants={PAGE_VARIANTS}
              initial="initial"
              animate="animate"
              exit="exit"
            >
              {activeNav === "overview" ? (
                <VaultOverview
                  accounts={activeAccounts}
                  categories={categories}
                  allocations={allocations}
                  recurring={recurring}
                  currency={currency}
                  selectedAccountId={selectedAccountId}
                  onSelectAccount={setSelectedAccountId}
                  onAddAccount={handleOpenCreateAccount}
                  onEditAccount={handleOpenEditAccount}
                  onArchiveAccount={handleArchiveAccount}
                  onEditAllocations={(acc) => setAllocatingAccount(acc)}
                  onRebalanceAccount={(acc) => setRebalancingAccount(acc)}
                  onPostRecurring={handlePostRecurring}
                  onQuickSpendEnvelope={(accId, catId) =>
                    handleOpenTransaction("expense", accId, catId)
                  }
                />
              ) : activeNav === "accounts" ? (
                <AccountsView
                  accounts={activeAccounts}
                  archivedAccounts={archivedAccounts}
                  currency={currency}
                  onAddAccount={handleOpenCreateAccount}
                  onEditAccount={handleOpenEditAccount}
                  onArchiveAccount={handleArchiveAccount}
                  onRestoreAccount={handleRestoreAccount}
                  onDeleteAccount={handleDeleteAccount}
                />
              ) : activeNav === "budgets" ? (
                <BudgetsView
                  accounts={activeAccounts}
                  categories={categories}
                  allocations={allocations}
                  currency={currency}
                  onCreateCategory={handleCreateCategory}
                  onDeleteCategory={handleDeleteCategory}
                  onEditAllocations={(acc) => setAllocatingAccount(acc)}
                  onRebalanceAccount={(acc) => setRebalancingAccount(acc)}
                />
              ) : activeNav === "transactions" ? (
                <TransactionsView
                  transactions={transactions}
                  accounts={allAccounts}
                  categories={categories}
                  currency={currency}
                  onUpdateMeta={handleUpdateTransactionMeta}
                  onDelete={handleDeleteTransaction}
                />
              ) : activeNav === "analytics" ? (
                <AnalyticsView
                  accounts={activeAccounts}
                  categories={categories}
                  allocations={allocations}
                  transactions={transactions}
                  currency={currency}
                />
              ) : (
                <SettingsView
                  themeMode={themeMode}
                  currency={currency}
                  accounts={activeAccounts}
                  categories={categories}
                  transactions={transactions}
                  recurring={recurring}
                  onChangeTheme={handleChangeTheme}
                  onChangeCurrency={handleChangeCurrency}
                  onCreateRecurring={handleCreateRecurring}
                  onDeleteRecurring={handleDeleteRecurring}
                  onPostRecurring={handlePostRecurring}
                  onExportBackup={exportFullBackup}
                  onRestoreBackup={handleRestoreBackup}
                />
              )}
            </motion.div>
          </AnimatePresence>
        )}

        <AccountFormModal
          open={accountModalOpen}
          onClose={() => setAccountModalOpen(false)}
          onSubmit={handleSubmitAccount}
          initialAccount={editingAccount}
          defaultType={defaultModalType}
          currency={currency}
        />

        <AllocationEditorModal
          open={Boolean(allocatingAccount)}
          onClose={() => setAllocatingAccount(null)}
          account={allocatingAccount}
          categories={categories}
          existingAllocations={allocatingAccountAllocs}
          currency={currency}
          onCreateCategory={handleCreateCategory}
          onSave={handleSaveAllocations}
        />

        <RebalanceModal
          open={Boolean(rebalancingAccount)}
          onClose={() => setRebalancingAccount(null)}
          account={rebalancingAccount}
          categories={categories}
          allocations={rebalancingAccountAllocs}
          currency={currency}
          onConfirm={handleApplyRebalance}
        />

        <TransactionModal
          open={txModalOpen}
          onClose={() => setTxModalOpen(false)}
          initialMode={txModalMode}
          initialAccountId={txPresetAccountId}
          initialCategoryId={txPresetCategoryId}
          accounts={activeAccounts}
          categories={categories}
          allocations={allocations}
          currency={currency}
          onRecordExpense={handleRecordExpense}
          onRecordIncome={handleRecordIncome}
          onRecordTransfer={handleRecordTransfer}
        />

        {showSplash && <LaunchSplash onDone={() => setShowSplash(false)} />}
      </AppShell>
    </MotionConfig>
  );
}

export default App;
