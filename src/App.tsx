import { useCallback, useEffect, useMemo, useRef, useState } from "react";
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
import { registerBackHandler } from "./lib/androidBack";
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
  getErrorMessage,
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
  setRecurringActive,
  updateAccount,
  updateCategory,
  updateRecurringTransaction,
  updateSetting,
  updateTransactionWithRollback,
  type AllocationDraft,
  type CreateRecurringInput,
  type RecordExpenseInput,
  type RecordIncomeInput,
  type RecordTransferInput,
  type UpdateTransactionInput,
} from "./lib/db";
import {
  applyTheme,
  subscribeSystemTheme,
  type ResolvedTheme,
  type ThemeMode,
} from "./lib/theme";
import { AppShell, type NavSection } from "./components/layout/AppShell";
import {
  getSkipSplashPreference,
  LaunchSplash,
} from "./components/layout/LaunchSplash";
import { VaultOverview } from "./components/VaultOverview";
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
import { Toast, type ToastMessage } from "./components/ui/Toast";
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
  const [showSplash, setShowSplash] = useState<boolean>(
    () => !getSkipSplashPreference(),
  );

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
  const [toast, setToast] = useState<ToastMessage | null>(null);
  const lastBackExitRef = useRef<number>(0);

  const showErrorToast = useCallback((err: unknown, fallback: string) => {
    setToast({
      id: Date.now(),
      tone: "error",
      text: getErrorMessage(err, fallback),
    });
  }, []);

  // Root Android Back handler: return to Overview from other tabs, double-back to exit
  useEffect(() => {
    return registerBackHandler(() => {
      if (activeNav !== "overview") {
        setActiveNav("overview");
        return true;
      }
      const now = Date.now();
      if (now - lastBackExitRef.current < 2000) {
        return false;
      }
      lastBackExitRef.current = now;
      setToast({
        id: now,
        tone: "success",
        text: "Swipe back again to exit Fold.",
      });
      return true;
    });
  }, [activeNav]);

  const refreshAccounts = useCallback(async () => {
    setAllAccounts(await listAccounts(true));
  }, []);

  const refreshCategories = useCallback(async () => {
    setCategories(await listCategories());
  }, []);

  const refreshAllocations = useCallback(async () => {
    setAllocations(await listAllAllocations());
  }, []);

  const refreshRecurring = useCallback(async () => {
    setRecurring(await listRecurringTransactions());
  }, []);

  const refreshFinancialState = useCallback(async () => {
    const [accounts, allocs, txs] = await Promise.all([
      listAccounts(true),
      listAllAllocations(),
      listTransactions(null),
    ]);
    setAllAccounts(accounts);
    setAllocations(allocs);
    setTransactions(txs);
  }, []);

  const refreshData = useCallback(async () => {
    const [settings, accounts, cats, allocs, txs, recs] = await Promise.all([
      getSettings(),
      listAccounts(true),
      listCategories(),
      listAllAllocations(),
      listTransactions(null),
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
    refreshData()
      .catch((err) => {
        if (active) showErrorToast(err, "Could not load local data.");
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [refreshData, showErrorToast]);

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
    updateSetting("theme", next).catch((err) =>
      showErrorToast(err, "Could not save theme preference."),
    );
  };

  const handleToggleTheme = () => {
    handleChangeTheme(resolvedTheme === "dark" ? "light" : "dark");
  };

  const handleChangeCurrency = (next: string) => {
    setCurrency(next);
    updateSetting("currency", next).catch((err) =>
      showErrorToast(err, "Could not save currency preference."),
    );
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
    await refreshAccounts();
  };

  const handleArchiveAccount = async (account: Account) => {
    try {
      await setAccountArchived(account.id, true);
      await refreshAccounts();
    } catch (err) {
      showErrorToast(err, "Could not archive account.");
    }
  };

  const handleRestoreAccount = async (account: Account) => {
    try {
      await setAccountArchived(account.id, false);
      await refreshAccounts();
    } catch (err) {
      showErrorToast(err, "Could not restore account.");
    }
  };

  const handleDeleteAccount = async (account: Account) => {
    try {
      await deleteAccountPermanently(account.id);
      await refreshFinancialState();
    } catch (err) {
      showErrorToast(err, "Could not delete account.");
    }
  };

  // --- Categories & Dynamic Allocations ---
  const handleCreateCategory = async (
    name: string,
    color: string,
  ): Promise<Category> => {
    const created = await createCategory({ name, color });
    await refreshCategories();
    return created;
  };

  const handleUpdateCategory = async (
    id: string,
    input: { name: string; color: string },
  ) => {
    await updateCategory(id, input);
    await refreshCategories();
  };

  const handleDeleteCategory = async (id: string) => {
    try {
      await deleteCategory(id);
      await Promise.all([refreshCategories(), refreshAllocations()]);
    } catch (err) {
      showErrorToast(err, "Could not delete category.");
    }
  };

  const handleSaveAllocations = async (
    account: Account,
    drafts: AllocationDraft[],
    applyToBalances: boolean,
  ) => {
    await saveAccountAllocations(account, drafts, applyToBalances);
    await refreshAllocations();
  };

  const handleApplyRebalance = async (
    account: Account,
    accountAllocs: AccountAllocation[],
  ) => {
    try {
      await applyAccountRebalance(account, accountAllocs);
      await refreshAllocations();
    } catch (err) {
      showErrorToast(err, "Could not rebalance envelopes.");
      throw err;
    }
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
    await refreshFinancialState();
  };

  const handleRecordIncome = async (input: RecordIncomeInput) => {
    await recordIncome(input);
    await refreshFinancialState();
  };

  const handleRecordTransfer = async (input: RecordTransferInput) => {
    await recordTransfer(input);
    await refreshFinancialState();
  };

  const handleUpdateTransaction = async (
    original: Transaction,
    input: UpdateTransactionInput,
  ) => {
    await updateTransactionWithRollback(original, input);
    await refreshFinancialState();
  };

  const handleDeleteTransaction = async (tx: Transaction) => {
    try {
      await deleteTransactionWithRollback(tx);
      await refreshFinancialState();
    } catch (err) {
      showErrorToast(err, "Could not delete transaction.");
    }
  };

  // --- Recurring & Backup ---
  const handleCreateRecurring = async (input: CreateRecurringInput) => {
    await createRecurringTransaction(input);
    await refreshRecurring();
  };

  const handleUpdateRecurring = async (
    id: string,
    input: CreateRecurringInput,
  ) => {
    await updateRecurringTransaction(id, input);
    await refreshRecurring();
  };

  const handleToggleRecurringActive = async (id: string, active: boolean) => {
    try {
      await setRecurringActive(id, active);
      await refreshRecurring();
    } catch (err) {
      showErrorToast(err, "Could not update recurring status.");
    }
  };

  const handleDeleteRecurring = async (id: string) => {
    try {
      await deleteRecurringTransaction(id);
      await refreshRecurring();
    } catch (err) {
      showErrorToast(err, "Could not delete recurring item.");
    }
  };

  const handlePostRecurring = async (item: RecurringTransaction) => {
    try {
      await postRecurringTransaction(item);
      await Promise.all([refreshFinancialState(), refreshRecurring()]);
    } catch (err) {
      showErrorToast(err, "Could not post recurring transaction.");
    }
  };

  const handleRestoreBackup = async (payload: BackupPayload) => {
    try {
      await restoreFullBackup(payload);
      await refreshData();
    } catch (err) {
      showErrorToast(err, "Could not restore backup.");
      throw err;
    }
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
                  archivedAccounts={archivedAccounts}
                  categories={categories}
                  allocations={allocations}
                  recurring={recurring}
                  currency={currency}
                  selectedAccountId={selectedAccountId}
                  onSelectAccount={setSelectedAccountId}
                  onAddAccount={handleOpenCreateAccount}
                  onEditAccount={handleOpenEditAccount}
                  onArchiveAccount={handleArchiveAccount}
                  onRestoreAccount={handleRestoreAccount}
                  onDeleteAccount={handleDeleteAccount}
                  onEditAllocations={(acc) => setAllocatingAccount(acc)}
                  onRebalanceAccount={(acc) => setRebalancingAccount(acc)}
                  onPostRecurring={handlePostRecurring}
                  onQuickSpendEnvelope={(accId, catId) =>
                    handleOpenTransaction("expense", accId, catId)
                  }
                />
              ) : activeNav === "budgets" ? (
                <BudgetsView
                  accounts={activeAccounts}
                  categories={categories}
                  allocations={allocations}
                  currency={currency}
                  onCreateCategory={handleCreateCategory}
                  onUpdateCategory={handleUpdateCategory}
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
                  onUpdateTransaction={handleUpdateTransaction}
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
                  onUpdateRecurring={handleUpdateRecurring}
                  onToggleRecurringActive={handleToggleRecurringActive}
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

        <Toast toast={toast} onDismiss={() => setToast(null)} />
        {showSplash && <LaunchSplash onDone={() => setShowSplash(false)} />}
      </AppShell>
    </MotionConfig>
  );
}

export default App;
